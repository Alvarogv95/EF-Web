const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { LoginPage } = require('../../../pages/login.page');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar que el usuario pueda cambiar el metodo de pago dentro de checkout sin crear pedido.
// Validaciones clave:
// 1) El flujo llega hasta "Completa el pago" con carrito controlado.
// 2) Se selecciona OXXO y se confirma que queda activo.
// 3) Se cambia a otro metodo disponible y se valida que la UI refleje el nuevo metodo.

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

async function ensureCartWithOneProduct(page, home, secondaryCart, mainCart) {
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await mainCart.clearCartIfPresent().catch(() => {});

  await page.goto(catalogPath, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await home.dismissAppBannerIfPresent();
  await home.dismissNotificationsIfPresent();

  await addFirstProductToCart(page);
  await secondaryCart.waitForSecondaryCart();
  await secondaryCart.validateGoToCartButton();
  await secondaryCart.goToCart();

  await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });
  await mainCart.validateBasicCartInfo();
  await mainCart.validateButtonProceedToCheckout();
}

async function advanceCheckoutToPayment(page, checkout) {
  const phoneInput = await resolvePhoneInput(page, checkout);
  if (await phoneInput.isVisible().catch(() => false)) {
    const currentDigits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
    if (currentDigits.length < 10) {
      await replaceInputValue(phoneInput, generatePhoneWithMonterreyLada());
    }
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

  await checkout.selectScheduleAndContinue();
  await checkout.fillDedicationAndContinue('Prueba cambio de metodo de pago', 'QA Pago');

  await expect
    .poll(async () => checkout.isPaymentStepActive(), {
      timeout: 15000,
      message: 'Checkout debe llegar al paso real de pago',
    })
    .toBeTruthy();
  return true;
}

async function findAlternatePaymentMethod(page, checkout) {
  const candidates = [
    {
      name: 'SPEI',
      locator: checkout.speiPaymentButton,
      evidence: async () => {
        const speiRadioChecked = await page.locator('input[value="spei"]').first().isChecked().catch(() => false);
        const speiCopyVisible = await page.getByText(/spei|transferencia|clabe|banco/i).first().isVisible().catch(() => false);
        return speiRadioChecked || speiCopyVisible;
      },
    },
    {
      name: 'Tarjeta de crédito o débito',
      locator: checkout.creditCardPaymentButton,
      evidence: async () => {
        const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
        const cardTextVisible = /tarjeta|cvv|cvc|vencimiento|titular|card/i.test(bodyText);
        const cardFieldVisible = await page
          .locator('input, textarea')
          .evaluateAll((elements) =>
            elements.some((element) => {
              const text = [
                element.getAttribute('name'),
                element.getAttribute('id'),
                element.getAttribute('placeholder'),
                element.getAttribute('autocomplete'),
                element.getAttribute('aria-label'),
              ].filter(Boolean).join(' ');
              const visible = Boolean(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
              return visible && /card|tarjeta|cvv|cvc|cc-|expir|venc/i.test(text);
            })
          )
          .catch(() => false);
        return cardTextVisible || cardFieldVisible;
      },
    },
    {
      name: 'Mercado Pago',
      locator: checkout.mercadoPagoPaymentButton,
      evidence: async () => page.getByText(/mercado pago/i).first().isVisible().catch(() => false),
    },
    {
      name: 'PayPal',
      locator: checkout.paypalPaymentButton,
      evidence: async () => page.getByText(/paypal/i).first().isVisible().catch(() => false),
    },
  ];

  for (const candidate of candidates) {
    if (await candidate.locator.isVisible().catch(() => false)) {
      return candidate;
    }
  }

  return null;
}

test('@regression @checkout @payments checkout should allow switching payment method before purchase', async ({ page, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'El cambio de metodo de pago se estabiliza en chromium.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'EF_USER y EF_PASS son requeridos para validar cambio de metodo de pago.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let alternatePaymentMethod = null;

  await test.step('iniciar sesión y preparar carrito con un producto', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });
    await ensureCartWithOneProduct(page, home, secondaryCart, mainCart);
  });

  await test.step('entrar a checkout y avanzar hasta pago', async () => {
    const entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    if (!entrySignals.navigatedToCheckout) {
      test.skip(true, `Checkout no abrió en este ambiente. URL actual: ${entrySignals.currentUrl}`);
    }

    const reachedPayment = await advanceCheckoutToPayment(page, checkout);
    if (!reachedPayment) {
      test.skip(true, 'No hay horarios disponibles en QA para llegar al paso de pago.');
    }
  });

  await test.step('seleccionar OXXO como metodo inicial', async () => {
    await checkout.selectOxxoPayment();
    const oxxoChecked = await checkout.oxxoPaymentRadio.isChecked().catch(() => false);
    const oxxoDescriptionVisible = await checkout.oxxoPaymentDescription.isVisible().catch(() => false);

    expect(
      oxxoChecked || oxxoDescriptionVisible,
      'OXXO debe quedar seleccionado antes de cambiar a otro metodo'
    ).toBeTruthy();
  });

  await test.step('cambiar a otro metodo disponible y validar que el estado cambia', async () => {
    alternatePaymentMethod = await findAlternatePaymentMethod(page, checkout);
    test.skip(!alternatePaymentMethod, 'No hay un segundo metodo de pago visible para validar cambio.');

    await clickSafe(alternatePaymentMethod.locator);
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(700);

    const alternateEvidence = await alternatePaymentMethod.evidence();
    const oxxoStillChecked = await checkout.oxxoPaymentRadio.isChecked().catch(() => false);
    const confirmationVisible = await page.getByText(/gracias por tu compra|pedido confirmado|monto a pagar|referencia/i).first().isVisible().catch(() => false);

    expect(confirmationVisible, 'Cambiar metodo de pago no debe crear pedido ni mostrar confirmacion').toBeFalsy();
    expect(
      alternateEvidence,
      `La UI debe mostrar evidencia del metodo seleccionado: ${alternatePaymentMethod.name}`
    ).toBeTruthy();
    expect(oxxoStillChecked, 'OXXO no debe permanecer seleccionado despues de cambiar de metodo').toBeFalsy();
  });

  await test.step('limpiar carrito como mejor esfuerzo', async () => {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await mainCart.clearCartIfPresent().catch(() => {});
  });
});
