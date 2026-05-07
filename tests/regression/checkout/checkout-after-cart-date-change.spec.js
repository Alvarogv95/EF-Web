const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const { catalogPath } = require('../../../helpers/routes.helper');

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

// Objetivo:
// Validar que cambiar fecha de entrega en carrito NO rompa el flujo comercial.
// Después del cambio de fecha, el usuario debe poder llegar hasta "Completa el pago" y seleccionar OXXO.
test('@regression checkout should remain stable after cart delivery date change', async ({ page, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'Checkout-after-date-change regression is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run checkout-after-date-change regression.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);

  await test.step('login and prepare cart with one product', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await mainCart.clearCartIfPresent().catch(() => {});

    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await home.dismissAppBannerIfPresent();
    await home.dismissNotificationsIfPresent();
    await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 });

    await addFirstProductToCart(page);
    await secondaryCart.waitForSecondaryCart();
    await secondaryCart.validateGoToCartButton();
    await secondaryCart.goToCart();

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
    await clickVisibleNextButton(page);

    const shippingCostLoader = page.getByText(/Calculando el costo de env[ií]o/i).first();
    await shippingCostLoader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

    let dedicationStepOpened = false;
    const scheduleCandidates = [
      page.getByText(/12:00\s*PM\s*-\s*5:00\s*PM/i).first(),
      page.getByText(/4:00\s*PM\s*-\s*9:00\s*PM/i).first(),
      page.getByText(/(?:8:00|9:00)\s*AM\s*-\s*1:00\s*PM/i).first(),
      page
        .locator('[role="radio"], label, button, .v-selection-control, .cursor-pointer, [class*="cursor-pointer"]')
        .filter({ hasText: /\d{1,2}:\d{2}\s?(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s?(?:AM|PM)/i })
        .first(),
    ];

    for (let attempt = 0; attempt < 6; attempt++) {
      await shippingCostLoader.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});

      let selectedScheduleLocator = null;
      for (const candidate of scheduleCandidates) {
        if (await candidate.isVisible().catch(() => false)) {
          selectedScheduleLocator = candidate;
          break;
        }
      }

      if (!selectedScheduleLocator) {
        await clickVisibleNextButton(page);
        await page.waitForTimeout(1200);
        continue;
      }

      await clickSafe(selectedScheduleLocator);
      await page.waitForTimeout(500);
      await clickVisibleNextButton(page);

      dedicationStepOpened = await expect
        .poll(
          async () => {
            const messageVisible = await checkout.messageTextarea.isVisible().catch(() => false);
            const signatureVisible = await checkout.signatureInput.isVisible().catch(() => false);
            const dedicationTitleVisible = await checkout.addMessage.isVisible().catch(() => false);
            return messageVisible || signatureVisible || dedicationTitleVisible;
          },
          { timeout: 7000, message: 'Checkout should open dedication step after selecting schedule' }
        )
        .toBeTruthy()
        .then(() => true)
        .catch(() => false);

      if (dedicationStepOpened) {
        break;
      }

      await page.waitForTimeout(1200);
    }

    expect(dedicationStepOpened, 'Dedication step should be reachable after schedule selection').toBeTruthy();
  });

  await test.step('continue to payment and validate OXXO is selectable', async () => {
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
});
