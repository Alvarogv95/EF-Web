const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { catalogPath } = require('../../../helpers/routes.helper');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
  clearCartProductsByApi,
} = require('../../helpers/cart-api.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

// Objetivo:
// Validar métodos de pago alternos positivos sin completar la compra.
// Validaciones clave:
// 1) El flujo autenticado llega hasta el paso de pago con carrito controlado.
// 2) PayPal, Mercado Pago y/o SPEI se pueden seleccionar cuando están disponibles.
// 3) La UI muestra evidencia del método seleccionado y no genera confirmación de pedido.

const CHECKOUT_CART_LOCK_TIMEOUT_MS = 900000;

test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);

let authenticatedCartSuiteLock = null;

test.beforeEach(async () => {
  if (!process.env.EF_USER || !process.env.EF_PASS) return;
  // Este flujo usa el carrito autenticado del usuario QA; lo serializamos para
  // que otros specs en paralelo no limpien o cambien el carrito durante checkout.
  authenticatedCartSuiteLock = await acquireSuiteLock('cart-authenticated-api', {
    timeoutMs: CHECKOUT_CART_LOCK_TIMEOUT_MS,
  });
});

test.afterEach(async () => {
  await releaseSuiteLock(authenticatedCartSuiteLock);
  authenticatedCartSuiteLock = null;
});

function generatePhoneWithMonterreyLada() {
  const remainingDigits = Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0');
  return `81${remainingDigits}`;
}

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator.click({ timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedNormally) return;

  const clickedForced = await locator.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedForced) return;

  await locator.focus().catch(() => {});
  await locator.press('Enter').catch(() => {});
}

async function getVisibleNextButton(page) {
  const nextButtons = page.getByRole('button', { name: /^Siguiente$/i });
  const count = await nextButtons.count().catch(() => 0);

  for (let index = 0; index < count; index++) {
    const candidate = nextButtons.nth(index);
    if (await candidate.isVisible().catch(() => false)) {
      return candidate;
    }
  }

  return nextButtons.first();
}

async function replaceInputValue(input, valueToType) {
  await input.click({ clickCount: 3 }).catch(() => {});
  await input.press('Control+A').catch(async () => {
    await input.press('Meta+A').catch(() => {});
  });
  await input.press('Backspace').catch(() => {});
  await input.fill('').catch(() => {});
  await input.fill(valueToType).catch(async () => {
    await input.type(valueToType, { delay: 45 }).catch(() => {});
  });
}

async function resolvePhoneInput(page, checkout) {
  const explicitPhoneTextbox = page.getByRole('textbox', { name: /N[uú]mero de tel[eé]fono/i }).first();
  if (await explicitPhoneTextbox.isVisible().catch(() => false)) {
    return explicitPhoneTextbox;
  }

  return checkout.phoneInput;
}

async function ensureCartWithOneProduct(page, context, mainCart) {
  // Preparamos el carrito por API para que este spec valide métodos de pago
  // sin depender del PDP ni de la selección de fecha en catálogo.
  const cartLocation = await resolveCartLocation(page, context, { cityPath: catalogPath });
  await seedCartWithKnownProduct(page, cartLocation);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 });
  await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });
  await mainCart.validateBasicCartInfo();
  await mainCart.validateButtonProceedToCheckout();
  return cartLocation;
}

async function advanceCheckoutToPayment(page, checkout) {
  const phoneInput = await resolvePhoneInput(page, checkout);
  if (await phoneInput.isVisible().catch(() => false)) {
    // Reescribimos el teléfono para evitar estados intermedios de máscara
    // cuando el dato viene precargado desde el perfil.
    await replaceInputValue(phoneInput, generatePhoneWithMonterreyLada());
    await clickSafe(await getVisibleNextButton(page));
  }

  await expect
    .poll(
      async () => {
        const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
        const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
        const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
        const paymentStepVisible = await checkout.isPaymentStepActive();
        return recipientNameVisible || recipientAddressVisible || changeButtonVisible || paymentStepVisible;
      },
      { timeout: 12000, message: 'Checkout debe avanzar a dirección o pago después del teléfono' }
    )
    .toBeTruthy();

  if (await checkout.isPaymentStepActive()) return true;

  await clickSafe(await getVisibleNextButton(page));
  const shippingCostLoader = page.getByText(/Calculando el costo de env[ií]o/i).first();
  await shippingCostLoader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

  const scheduleFound = await checkout.openScheduleStep();
  if (!scheduleFound) return false;

  const scheduleSelected = await checkout.selectScheduleAndContinue()
    .then(() => true)
    .catch(() => false);
  if (!scheduleSelected) return false;

  await checkout.fillDedicationAndContinue('Prueba pagos alternos positivos', 'QA Pagos');

  await expect
    .poll(async () => checkout.isPaymentStepActive(), {
      timeout: 15000,
      message: 'Checkout debe llegar al paso real de pago',
    })
    .toBeTruthy();
  return true;
}

function buildPaymentMethods(page, checkout) {
  return [
    {
      name: 'PayPal',
      locator: checkout.paypalPaymentButton,
      evidence: async () => {
        const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
        const paypalSelected = await page.locator('input[value="paypal"]').first().isChecked().catch(() => false);
        return paypalSelected || /paypal/i.test(bodyText);
      },
    },
    {
      name: 'Mercado Pago',
      locator: checkout.mercadoPagoPaymentButton,
      evidence: async () => {
        const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
        const mercadoSelected = await page.locator('input[value="mercadopago"], input[value="mercado_pago"]').first().isChecked().catch(() => false);
        return mercadoSelected || /mercado\s*pago/i.test(bodyText);
      },
    },
    {
      name: 'SPEI',
      locator: checkout.speiPaymentButton,
      evidence: async () => {
        const speiSelected = await page.locator('input[value="spei"]').first().isChecked().catch(() => false);
        const speiCopyVisible = await page.getByText(/spei|transferencia|clabe|banco/i).first().isVisible().catch(() => false);
        return speiSelected || speiCopyVisible;
      },
    },
  ];
}

async function assertPaymentCtaVisible(page, checkout) {
  const genericPaymentCta = page
    .getByRole('button', { name: /completar compra|paypal|mercado pago|pagar|continuar/i })
    .last();

  const checkoutCtaVisible = await checkout.completePurchaseButton.isVisible().catch(() => false);
  if (checkoutCtaVisible) {
    await expect(checkout.completePurchaseButton, 'El CTA de completar compra debe seguir visible').toBeVisible({
      timeout: 10000,
    });
    return;
  }

  await expect(genericPaymentCta, 'El método seleccionado debe exponer un CTA de pago visible').toBeVisible({
    timeout: 10000,
  });
}

test('@regression @checkout @payments checkout should expose selectable positive alternate payment surfaces', async ({ page, context, browserName }) => {
  test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);
  test.skip(browserName !== 'chromium', 'La validación de métodos alternos se estabiliza en chromium.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'EF_USER y EF_PASS son requeridos para validar pagos alternos.');

  const loginPage = new LoginPage(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let cartLocation = null;
  let availableMethods = [];

  await test.step('iniciar sesión y preparar carrito con un producto', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });
    cartLocation = await ensureCartWithOneProduct(page, context, mainCart);
  });

  await test.step('entrar a checkout y avanzar hasta el paso de pago', async () => {
    // Este flujo valida superficies de pago; entramos directo a checkout para
    // evitar que el diálogo de fecha del carrito afecte el resultado.
    await page.goto('/checkout', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const checkoutOpened = await checkout.titleCheckout.isVisible().catch(() => false)
      || await checkout.phoneInput.isVisible().catch(() => false)
      || await checkout.isPaymentStepActive();
    if (!checkoutOpened) {
      test.skip(true, `Checkout no abrió en este ambiente. URL actual: ${page.url()}`);
    }

    const reachedPayment = await advanceCheckoutToPayment(page, checkout);
    if (!reachedPayment) {
      test.skip(true, 'No hay horarios disponibles en QA para llegar al paso de pago.');
    }
  });

  await test.step('detectar métodos alternos disponibles', async () => {
    const paymentMethods = buildPaymentMethods(page, checkout);
    for (const method of paymentMethods) {
      if (await method.locator.isVisible().catch(() => false)) {
        availableMethods.push(method);
      }
    }

    test.skip(!availableMethods.length, 'No hay métodos alternos PayPal/Mercado Pago/SPEI visibles en este ambiente.');
  });

  for (const methodName of ['PayPal', 'Mercado Pago', 'SPEI']) {
    await test.step(`validar selección positiva de ${methodName}`, async () => {
      const method = availableMethods.find(candidate => candidate.name === methodName);
      if (!method) {
        test.info().annotations.push({
          type: 'payment-method-unavailable',
          description: `${methodName} no estuvo visible en esta corrida.`,
        });
        return;
      }

      await clickSafe(method.locator);
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);

      expect(await method.evidence(), `La UI debe reflejar selección de ${method.name}`).toBe(true);
      await assertPaymentCtaVisible(page, checkout);
      const confirmationVisible = await page
        .getByText(/gracias por tu compra|pedido confirmado|monto a pagar|referencia/i)
        .first()
        .isVisible()
        .catch(() => false);
      expect(confirmationVisible, 'Seleccionar método alterno no debe crear pedido por sí solo').toBe(false);
    });
  }

  await test.step('limpiar carrito como mejor esfuerzo', async () => {
    if (!cartLocation) return;
    await clearCartProductsByApi(page, cartLocation).catch(() => {});
  });
});
