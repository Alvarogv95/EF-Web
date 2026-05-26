const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const { catalogPath } = require('../../../helpers/routes.helper');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
  clearCartProductsByApi,
} = require('../../helpers/cart-api.helper');

// Objetivo:
// Validar el flujo de checkout after cart date change en regression para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

function generatePhoneWithMonterreyLada() {
  const ladaPrefix = '81';
  const remainingDigits = Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0');
  return `${ladaPrefix}${remainingDigits}`;
}

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator
    .click({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (clickedNormally) {
    return;
  }

  const clickedForced = await locator
    .click({ force: true, timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (clickedForced) {
    return;
  }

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

async function clickVisibleNextButton(page) {
  const nextButton = await getVisibleNextButton(page);
  await clickSafe(nextButton);
}

async function replacePhoneInputValue(phoneInput, valueToType) {
  await phoneInput.click({ clickCount: 3 }).catch(() => {});
  await phoneInput.press('Control+A').catch(async () => {
    await phoneInput.press('Meta+A').catch(() => {});
  });
  await phoneInput.press('Backspace').catch(() => {});
  await phoneInput.fill('');
  await phoneInput.fill(valueToType).catch(async () => {
    await phoneInput.type(valueToType, { delay: 70 }).catch(() => {});
  });
}

async function resolvePhoneInput(page, checkout) {
  const explicitPhoneTextbox = page.getByRole('textbox', { name: /N[uú]mero de tel[eé]fono/i }).first();
  if (await explicitPhoneTextbox.isVisible().catch(() => false)) {
    return explicitPhoneTextbox;
  }

  return checkout.phoneInput;
}

async function isPaymentStepActive(checkout) {
  return await checkout.completePurchaseButton.isVisible().catch(() => false)
    || await checkout.oxxoPaymentButton.isVisible().catch(() => false)
    || await checkout.oxxoPaymentRadio.isVisible().catch(() => false);
}

async function isDedicationStepActive(checkout) {
  const messageVisible = await checkout.messageTextarea.isVisible().catch(() => false);
  const signatureVisible = await checkout.signatureInput.isVisible().catch(() => false);
  return messageVisible || signatureVisible;
}

// Objetivo:
// Validar que cambiar fecha de entrega en carrito NO rompa el flujo comercial.
// Después del cambio de fecha, el usuario debe poder llegar hasta "Completa el pago" y seleccionar OXXO.
test('@regression @checkout @cart @calendar checkout should remain stable after cart delivery date change', async ({ page, context, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'Checkout-after-date-change regression is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run checkout-after-date-change regression.');

  const loginPage = new LoginPage(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let cartLocation = null;

  await test.step('login and prepare cart with one product', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

    // Preparamos el carrito por API para que este spec valide el cambio de fecha
    // desde carrito/checkout sin depender de la disponibilidad del PDP.
    cartLocation = await resolveCartLocation(page, context, { cityPath: catalogPath });
    await seedCartWithKnownProduct(page, cartLocation);
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });
    await mainCart.validateBasicCartInfo();
    await mainCart.validateOrderSummaryInfo();
    await mainCart.validateButtonProceedToCheckout();
  });

  await test.step('change delivery date from cart and validate recalculation signals', async () => {
    const initialTotal = await mainCart.getCartTotal().catch(() => '');
    const dateSignals = await mainCart.updateDeliveryDateFromCart();

    expect(
      dateSignals.currentDeliveryDate,
      'Cart should keep a visible delivery date value after changing date'
    ).toBeTruthy();

    if (!dateSignals.dateSelected) {
      test.info().annotations.push({
        type: 'date-selection-not-confirmed',
        description: `Date helper could not confirm a new date. previous="${dateSignals.previousDeliveryDate}", current="${dateSignals.currentDeliveryDate}"`,
      });
    }

    const cartItemsAfterDateChange = await mainCart.containerItems.count().catch(() => 0);
    if (cartItemsAfterDateChange === 0) {
      test.info().annotations.push({
        type: 'cart-product-unavailable-after-date-change',
        description: `El carrito quedó vacío después de cambiar fecha. Fecha previa="${dateSignals.previousDeliveryDate}", fecha actual="${dateSignals.currentDeliveryDate}".`,
      });
      test.skip(true, 'El producto de prueba no quedó disponible después del cambio de fecha en QA.');
    }

    const totalAfterDateChange = await mainCart.getCartTotal().catch(() => '');
    expect(
      totalAfterDateChange,
      'Cart total should remain visible after changing delivery date'
    ).toBeTruthy();

    if (initialTotal && totalAfterDateChange && initialTotal !== totalAfterDateChange) {
      test.info().annotations.push({
        type: 'total-changed-after-date-update',
        description: `Cart total changed after delivery date update: before=${initialTotal}, after=${totalAfterDateChange}`,
      });
    }
  });

  await test.step('enter checkout from cart after date change', async () => {
    const entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    expect(
      entrySignals.navigatedToCheckout,
      `Checkout must open after cart date change. Signals: ${JSON.stringify(entrySignals)}`
    ).toBeTruthy();

    await expect(checkout.titleCheckout).toBeVisible({ timeout: 15000 });
    await checkout.validateVisibilityOfPhoneInput();
  });

  await test.step('fill phone and advance to shipping step', async () => {
    const phoneInput = await resolvePhoneInput(page, checkout);
    const currentDigits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
    const targetPhone = currentDigits.length >= 10
      ? currentDigits.slice(-10)
      : generatePhoneWithMonterreyLada();

    if (currentDigits.length < 10) {
      await replacePhoneInputValue(phoneInput, targetPhone);
    }

    await expect
      .poll(async () => {
        const digits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
        return digits.slice(-10).length;
      }, {
        timeout: 7000,
        message: 'Phone input should contain a valid value before continue',
      })
      .toBe(10);

    let shippingStepOpened = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      await clickVisibleNextButton(page);

      shippingStepOpened = await expect
        .poll(
          async () => {
            const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
            const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
            const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
            const phoneStepVisible = await page.getByRole('textbox', { name: /N[uú]mero de tel[eé]fono/i }).first().isVisible().catch(() => false);
            return recipientNameVisible || recipientAddressVisible || changeButtonVisible || !phoneStepVisible;
          },
          { timeout: 6000, message: 'Checkout should advance to shipping step' }
        )
        .toBeTruthy()
        .then(() => true)
        .catch(() => false);

      if (shippingStepOpened) {
        break;
      }

      await page.waitForTimeout(1000);
    }

    expect(shippingStepOpened, 'Checkout should advance to shipping step').toBeTruthy();
  });

  await test.step('continue to schedule and then dedication', async () => {
    const scheduleStepOpened = await checkout.openScheduleStep();
    expect(
      scheduleStepOpened,
      'Checkout should open the schedule step before selecting a delivery window'
    ).toBeTruthy();

    // El helper de checkout toma el primer horario disponible y, si no avanza,
    // intenta con el siguiente horario visible sin depender de horas hardcodeadas.
    await checkout.selectScheduleAndContinue();

    const dedicationStepOpened = await isDedicationStepActive(checkout) || await isPaymentStepActive(checkout);
    expect(dedicationStepOpened, 'Dedication or payment step should be reachable after schedule selection').toBeTruthy();
  });

  await test.step('continue to payment and validate OXXO is selectable', async () => {
    if (await isPaymentStepActive(checkout)) {
      await checkout.selectOxxoPayment();
      await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
      await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });
      return;
    }

    await expect(checkout.messageTextarea).toBeVisible({ timeout: 10000 });
    await expect(checkout.signatureInput).toBeVisible({ timeout: 10000 });

    await checkout.messageTextarea.fill('Prueba cambio fecha antes de checkout');
    await checkout.signatureInput.fill('QA Date Change');
    await clickVisibleNextButton(page);

    await expect(checkout.completeYouPayment).toBeVisible({ timeout: 15000 });
    await checkout.selectOxxoPayment();
    await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
    await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });
  });

  await test.step('cleanup cart (best effort)', async () => {
    if (!cartLocation) return;
    await clearCartProductsByApi(page, cartLocation).catch(() => {});
  });
});
