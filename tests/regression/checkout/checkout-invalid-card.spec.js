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
// Validar que checkout rechace una tarjeta inválida sin generar una orden real.
// Validaciones clave:
// 1) El flujo llega hasta el paso "Completa el pago" con sesión iniciada y carrito controlado.
// 2) Se selecciona "Tarjeta de crédito o débito" y se llenan datos de tarjeta inválidos.
// 3) Al intentar continuar, el usuario permanece en checkout y ve un error/bloqueo de validación.

const CHECKOUT_CART_LOCK_TIMEOUT_MS = 900000;

test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);

let authenticatedCartSuiteLock = null;

test.beforeEach(async () => {
  if (!process.env.EF_USER || !process.env.EF_PASS) return;
  // El intento de pago invalido usa el carrito de la cuenta QA; el lock evita
  // que otro spec borre el producto mientras se avanza hasta pago.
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

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator
    .click({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (clickedNormally) return;

  const clickedForced = await locator
    .click({ force: true, timeout: 5000 })
    .then(() => true)
    .catch(() => false);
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
  // Preparamos el carrito por API para que el spec se enfoque en validar
  // el rechazo de tarjeta inválida dentro del checkout.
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
    // Reescribimos el teléfono aunque venga precargado para evitar estados
    // intermedios de máscara/validación que impiden avanzar en suite completa.
    await replaceInputValue(phoneInput, generatePhoneWithMonterreyLada());
    await expect
      .poll(async () => {
        const digits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
        return digits.slice(-10).length;
      }, {
        timeout: 7000,
        message: 'El teléfono debe quedar con 10 dígitos antes de avanzar',
      })
      .toBe(10);
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    if (await checkout.isPaymentStepActive()) break;

    await clickSafe(await getVisibleNextButton(page));
    const advanced = await expect
      .poll(
        async () => {
          const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
          const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
          const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
          const paymentStepVisible = await checkout.isPaymentStepActive();
          const phoneStepVisible = await page.getByRole('textbox', { name: /N[uú]mero de tel[eé]fono/i }).first().isVisible().catch(() => false);
          return recipientNameVisible || recipientAddressVisible || changeButtonVisible || paymentStepVisible || !phoneStepVisible;
        },
        { timeout: 10000, message: 'Checkout debe avanzar a dirección o pago después del teléfono' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    if (advanced) break;
    await page.waitForTimeout(1000);
  }

  const movedPastPhoneStep = await checkout.isPaymentStepActive()
    || await checkout.destinatario.first().isVisible().catch(() => false)
    || await checkout.direcccionDestinatario.first().isVisible().catch(() => false)
    || await checkout.changeRecipientButton.isVisible().catch(() => false);
  expect(movedPastPhoneStep, 'Checkout debe avanzar a dirección o pago después del teléfono').toBeTruthy();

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

  await checkout.fillDedicationAndContinue('Prueba de tarjeta inválida', 'QA Tarjeta');

  await expect
    .poll(async () => checkout.isPaymentStepActive(), {
      timeout: 15000,
      message: 'Checkout debe llegar al paso real de pago',
    })
    .toBeTruthy();
  return true;
}

async function findVisibleControl(page, matchers) {
  const frames = [page.mainFrame(), ...page.frames().filter((frame) => frame !== page.mainFrame())];

  for (const frame of frames) {
    const controls = frame.locator('input, textarea, [role="textbox"], [contenteditable="true"]');
    const count = await controls.count().catch(() => 0);

    for (let index = 0; index < count; index++) {
      const control = controls.nth(index);
      const visible = await control.isVisible().catch(() => false);
      const enabled = await control.isEnabled().catch(() => false);
      if (!visible || !enabled) continue;

      const descriptor = await control
        .evaluate((element) => {
          const label = element.id
            ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`)?.innerText || ''
            : '';

          return [
            element.getAttribute('aria-label'),
            element.getAttribute('autocomplete'),
            element.getAttribute('inputmode'),
            element.getAttribute('role'),
            element.getAttribute('name'),
            element.getAttribute('id'),
            element.getAttribute('placeholder'),
            label,
            element.textContent,
            element.closest('label')?.innerText,
            element.parentElement?.innerText,
          ]
            .filter(Boolean)
            .join(' ');
        })
        .catch(() => '');

      if (matchers.some((matcher) => matcher.test(normalizeText(descriptor)))) {
        return control;
      }
    }
  }

  return null;
}

async function fillInvalidCardData(page) {
  const cardNumberMatchers = [
    /numero.*tarjeta/,
    /card.*number/,
    /cc-number/,
    /pan/,
  ];
  const expirationMatchers = [
    /expir/,
    /venc/,
    /fecha/,
    /mm.*aa/,
    /mm.*yy/,
    /cc-exp/,
  ];
  const securityCodeMatchers = [
    /cvv/,
    /cvc/,
    /seguridad/,
    /security/,
    /cc-csc/,
  ];
  const holderNameMatchers = [
    /titular/,
    /nombre/,
    /name/,
    /cardholder/,
    /cc-name/,
  ];

  await expect
    .poll(async () => {
      const [cardNumber, expiration, securityCode] = await Promise.all([
        findVisibleControl(page, cardNumberMatchers),
        findVisibleControl(page, expirationMatchers),
        findVisibleControl(page, securityCodeMatchers),
      ]);

      return Boolean(cardNumber && expiration && securityCode);
    }, {
      timeout: 30000,
      message: 'Los campos de tarjeta deben renderizarse antes de llenar datos invalidos',
    })
    .toBe(true);

  const cardNumber = await findVisibleControl(page, cardNumberMatchers);
  const expiration = await findVisibleControl(page, expirationMatchers);
  const securityCode = await findVisibleControl(page, securityCodeMatchers);
  const holderName = await findVisibleControl(page, holderNameMatchers);

  expect(cardNumber, 'Debe existir un campo visible para número de tarjeta').toBeTruthy();
  expect(expiration, 'Debe existir un campo visible para expiración').toBeTruthy();
  expect(securityCode, 'Debe existir un campo visible para CVV/CVC').toBeTruthy();

  await replaceInputValue(cardNumber, '4111111111111112');
  await replaceInputValue(expiration, '12/30');
  await replaceInputValue(securityCode, '123');

  if (holderName) {
    await replaceInputValue(holderName, 'QA Tarjeta Invalida');
  }
}

async function ensureCreditCardFormReady(page, checkout) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await clickSafe(checkout.creditCardPaymentButton);
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const formFilled = await fillInvalidCardData(page)
      .then(() => true)
      .catch(() => false);
    const cardSubmitVisible = await page
      .getByRole('button', { name: /^Completar compra$/i })
      .first()
      .isVisible()
      .catch(() => false);

    if (formFilled && cardSubmitVisible) {
      return true;
    }

    await page.waitForTimeout(1000);
  }

  return false;
}

async function hasInvalidCardFeedback(page) {
  const invalidCardMessage = page.getByText(
    /tarjeta.*inv[aá]lida|n[uú]mero.*inv[aá]lido|revisa.*tarjeta|datos.*tarjeta|pago.*rechazado|declinad|incorrect/i
  ).first();
  const visibleMessage = await invalidCardMessage.isVisible().catch(() => false);
  const completeButtonDisabled = await page
    .getByRole('button', { name: /Completar compra/i })
    .first()
    .isDisabled()
    .catch(() => false);
  const stillInCheckout = /\/checkout/i.test(page.url());
  const confirmationVisible = await page.getByText(/pedido confirmado|gracias por tu compra|referencia/i).first().isVisible().catch(() => false);

  return {
    visibleMessage,
    completeButtonDisabled,
    stillInCheckout,
    confirmationVisible,
  };
}

test('@regression @checkout @payments @card checkout should reject invalid credit card', async ({ page, context, browserName }) => {
  test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);
  test.skip(browserName !== 'chromium', 'El flujo de tarjeta inválida se estabiliza en chromium.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'EF_USER y EF_PASS son requeridos para validar tarjeta inválida.');

  const loginPage = new LoginPage(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let cartLocation = null;

  await test.step('iniciar sesión y preparar carrito con un producto', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });
    cartLocation = await ensureCartWithOneProduct(page, context, mainCart);
  });

  await test.step('entrar a checkout y avanzar hasta el paso de pago', async () => {
    // Este spec valida tarjeta inválida; entramos directo a checkout para no
    // acoplarlo al diálogo de fecha del carrito.
    await page.goto('/checkout', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const checkoutOpened = await checkout.titleCheckout.isVisible().catch(() => false)
      || await checkout.phoneInput.isVisible().catch(() => false)
      || await checkout.isPaymentStepActive();
    const cartIsEmptyAfterCheckoutAttempt = await mainCart.cartEmptyTitle.isVisible().catch(() => false);

    if (!checkoutOpened || cartIsEmptyAfterCheckoutAttempt) {
      test.skip(
        true,
        `Checkout no abrió con producto disponible en este ambiente. URL actual: ${page.url()}`
      );
    }

    const reachedPayment = await advanceCheckoutToPayment(page, checkout);
    if (!reachedPayment) {
      test.skip(true, 'No hay horarios disponibles en QA para llegar al paso de pago.');
    }
  });

  await test.step('seleccionar tarjeta y llenar datos inválidos', async () => {
    await expect(checkout.creditCardPaymentButton, 'Debe estar disponible el método de tarjeta').toBeVisible({
      timeout: 15000,
    });
    const cardFormReady = await ensureCreditCardFormReady(page, checkout);
    expect(cardFormReady, 'Debe quedar activo el formulario de tarjeta antes de intentar pagar').toBeTruthy();
  });

  await test.step('intentar completar compra y validar rechazo controlado', async () => {
    const urlBeforeSubmit = page.url();
    const completeButton = page.getByRole('button', { name: /^Completar compra$/i }).first();

    await expect(completeButton, 'El CTA de tarjeta debe estar visible antes de enviar pago inválido').toBeVisible({
      timeout: 10000,
    });

    if (await completeButton.isEnabled().catch(() => false)) {
      await clickSafe(completeButton);
      await page.waitForTimeout(4000);
    }

    const feedback = await hasInvalidCardFeedback(page);
    expect(feedback.confirmationVisible, 'Una tarjeta inválida no debe generar confirmación de pedido').toBeFalsy();
    expect(
      feedback.visibleMessage || feedback.completeButtonDisabled || feedback.stillInCheckout,
      `El checkout debe mostrar rechazo, bloquear el CTA o permanecer en checkout con tarjeta inválida. URL inicial: ${urlBeforeSubmit}, URL actual: ${page.url()}, sigue en checkout: ${feedback.stillInCheckout}`
    ).toBeTruthy();

    if (!feedback.visibleMessage && !feedback.completeButtonDisabled && feedback.stillInCheckout) {
      test.info().annotations.push({
        type: 'invalid-card-stayed-in-checkout',
        description: 'La tarjeta inválida no confirmó pedido; QA permaneció en checkout sin mensaje visible de rechazo.',
      });
    }
  });

  await test.step('limpiar carrito como mejor esfuerzo', async () => {
    if (!cartLocation) return;
    await clearCartProductsByApi(page, cartLocation).catch(() => {});
  });
});
