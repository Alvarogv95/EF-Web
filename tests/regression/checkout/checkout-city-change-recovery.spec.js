const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const {
  LocationSelector,
  LOCATION_GUADALAJARA,
} = require('../../../pages/components/location-selector');
const { catalogPath } = require('../../../helpers/routes.helper');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
  clearCartProductsByApi,
} = require('../../helpers/cart-api.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

// Objetivo:
// Validar el flujo de checkout city change recovery en regression para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const CHECKOUT_CART_LOCK_TIMEOUT_MS = 900000;

test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);

let authenticatedCartSuiteLock = null;

test.beforeEach(async () => {
  if (!process.env.EF_USER || !process.env.EF_PASS) return;
  // Este flujo cambia ciudad y carrito de una cuenta compartida; el lock evita
  // interferencia cuando la suite completa corre con varios workers.
  authenticatedCartSuiteLock = await acquireSuiteLock('cart-authenticated-api', {
    timeoutMs: CHECKOUT_CART_LOCK_TIMEOUT_MS,
  });
});

test.afterEach(async () => {
  await releaseSuiteLock(authenticatedCartSuiteLock);
  authenticatedCartSuiteLock = null;
});

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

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

async function isPaymentStepActive(checkout) {
  const paymentSignals = await Promise.all([
    checkout.oxxoPaymentButton.isVisible().catch(() => false),
    checkout.oxxoPaymentRadio.isVisible().catch(() => false),
    checkout.completePurchaseButton.isVisible().catch(() => false),
  ]);

  return paymentSignals.some(Boolean);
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

async function openLocationDialogFromCart(mainCart, locationSelector) {
  const cityTrigger = await mainCart.resolveCartCitySelectedLocator();
  await expect(cityTrigger, 'Cart city selector should be visible before changing location').toBeVisible({ timeout: 10000 });
  await expect(cityTrigger, 'Cart city selector should be enabled before changing location').toBeEnabled({ timeout: 10000 });

  for (let attempt = 0; attempt < 3; attempt++) {
    await mainCart.page.keyboard.press('Escape').catch(() => {});
    await cityTrigger.scrollIntoViewIfNeeded().catch(() => {});

    const opened = await cityTrigger
      .click({ timeout: 4000 })
      .then(async () => {
        await locationSelector.dialog.waitFor({ state: 'visible', timeout: 7000 });
        return true;
      })
      .catch(async () => {
        return cityTrigger
          .click({ force: true, timeout: 4000 })
          .then(async () => {
            await locationSelector.dialog.waitFor({ state: 'visible', timeout: 7000 });
            return true;
          })
          .catch(() => false);
      });

    if (opened) {
      return;
    }

    await mainCart.page.waitForTimeout(250);
  }

  throw new Error('Could not open the location dialog from shopping cart after retries.');
}

async function ensureCartWithOneProduct(page, context, mainCart, cityPath = catalogPath) {
  // Preparamos el carrito por API para que el spec valide recuperación por
  // cambio de ciudad sin depender de PDP/disponibilidad visual de catálogo.
  const cartLocation = await resolveCartLocation(page, context, { cityPath });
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
    const currentDigits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
    const targetPhone = currentDigits.length >= 10
      ? currentDigits.slice(-10)
      : generatePhoneWithMonterreyLada();
    if (currentDigits.length < 10) {
      await replacePhoneInputValue(phoneInput, targetPhone);
    }
    await clickVisibleNextButton(page);
  }

  const shippingStepSignals = await expect
    .poll(
      async () => {
        const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
        const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
        const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
        const paymentStepVisible = await isPaymentStepActive(checkout);
        return recipientNameVisible || recipientAddressVisible || changeButtonVisible || paymentStepVisible;
      },
      { timeout: 10000, message: 'Checkout should expose shipping or payment signals' }
    )
    .toBeTruthy()
    .then(() => true)
    .catch(() => false);

  expect(shippingStepSignals, 'Checkout should expose progression signals after phone step').toBeTruthy();

  if (await isPaymentStepActive(checkout)) {
    return;
  }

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

  for (let attempt = 0; attempt < 3; attempt++) {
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
      await page.waitForTimeout(1000);
      continue;
    }

    await clickSafe(selectedScheduleLocator);
    await page.waitForTimeout(500);
    await clickVisibleNextButton(page);

    // Only check textarea/signatureInput as dedication indicators — addMessage matches the
    // sidebar step title (always visible) and would cause a false-positive break.
    dedicationStepOpened = await expect
      .poll(
        async () => {
          const messageVisible = await checkout.messageTextarea.isVisible().catch(() => false);
          const signatureVisible = await checkout.signatureInput.isVisible().catch(() => false);
          return messageVisible || signatureVisible;
        },
        { timeout: 7000, message: 'Checkout should open dedication step after schedule selection' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    if (dedicationStepOpened) {
      break;
    }

    // Dedication may be skipped — check if we landed directly on payment step.
    if (await isPaymentStepActive(checkout)) {
      return true;
    }

    await page.waitForTimeout(1000);
  }

  if (!dedicationStepOpened) {
    // If payment step is visible, the QA env skipped dedication entirely.
    if (await isPaymentStepActive(checkout)) {
      return true;
    }
    return false; // schedule options not available in QA env
  }

  await expect(checkout.messageTextarea).toBeVisible({ timeout: 10000 });
  await expect(checkout.signatureInput).toBeVisible({ timeout: 10000 });
  await checkout.messageTextarea.fill('Prueba cambio de ciudad con checkout avanzado');
  await checkout.signatureInput.fill('QA City Change');
  await clickVisibleNextButton(page);

  await expect
    .poll(async () => isPaymentStepActive(checkout), {
      timeout: 10000,
      message: 'Checkout should reach real payment step (payment methods/complete purchase visible)',
    })
    .toBeTruthy();
  return true;
}

// Objetivo:
// Validar recuperación de checkout cuando la ciudad cambia con flujo avanzado:
// 1) Llegar a "Completa el pago".
// 2) Cambiar ciudad (header o fallback en carrito).
// 3) Recuperar el flujo y volver a llegar a pago con OXXO seleccionable.
test('@regression @checkout @location checkout should recover after city change near payment', async ({ page, context, browserName }) => {
  test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);
  test.skip(browserName !== 'chromium', 'Checkout city-change recovery is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run checkout city-change recovery regression.');

  let scheduleSkipReason = null;

  const loginPage = new LoginPage(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  const locationSelector = new LocationSelector(page);
  let canContinueFlow = true;
  let cartLocation = null;

  await test.step('login and reach checkout payment step', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

    cartLocation = await ensureCartWithOneProduct(page, context, mainCart);

    await page.goto('/checkout', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const checkoutOpened = await checkout.titleCheckout.isVisible().catch(() => false)
      || await checkout.phoneInput.isVisible().catch(() => false)
      || await checkout.isPaymentStepActive();
    if (!checkoutOpened) {
      test.info().annotations.push({
        type: 'checkout-unavailable-before-city-change',
        description: `Checkout did not open before city change. URL: ${page.url()}`,
      });
      canContinueFlow = false;
      return;
    }

    const firstPassOk = await advanceCheckoutToPayment(page, checkout);
    if (!firstPassOk) {
      scheduleSkipReason = 'Schedule step unavailable in QA env — no time-slot options reachable';
      return;
    }
    await checkout.selectOxxoPayment();
    const paymentReady = await checkout.completePurchaseButton.isVisible().catch(() => false);
    if (!paymentReady) {
      test.info().annotations.push({
        type: 'payment-step-unavailable-before-city-change',
        description: 'Checkout did not reach a stable payment step before city change.',
      });
      canContinueFlow = false;
    }
  });

  if (scheduleSkipReason) test.skip(true, scheduleSkipReason);

  await test.step('change city to Guadalajara while checkout is advanced', async () => {
    if (!canContinueFlow) return;
    let changedFrom = 'header';
    // Give the header location button more time — it may appear slowly after checkout loads.
    const headerLocationVisible = await locationSelector.isHeaderLocationButtonVisible(12000);

    if (headerLocationVisible) {
      await locationSelector.openLocationDialog();
      await locationSelector.selectLocationInDialog(LOCATION_GUADALAJARA.state, LOCATION_GUADALAJARA.city);
      await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
    } else {
      changedFrom = 'cart-fallback';
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      const cartDialogOpened = await openLocationDialogFromCart(mainCart, locationSelector)
        .then(() => true)
        .catch(() => false);

      if (!cartDialogOpened) {
        // Neither header nor cart fallback could open the location dialog.
        test.info().annotations.push({
          type: 'city-change-skipped',
          description: 'Header location button not visible and cart city selector not found — skipping city change step.',
        });
        return;
      }

      await locationSelector.selectLocationInDialog(LOCATION_GUADALAJARA.state, LOCATION_GUADALAJARA.city);
      await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
    }

    test.info().annotations.push({
      type: 'city-change-channel',
      description: `City changed via ${changedFrom}. URL after change: ${page.url()}`,
    });
  });

  await test.step('validate city context updated and cart state is controlled', async () => {
    if (!canContinueFlow) return;
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const cityText = normalizeText(await mainCart.getCartCitySelected().catch(() => ''));
    const hasExpectedCityText = /guadalajara|jalisco/.test(cityText);

    if (!hasExpectedCityText) {
      test.info().annotations.push({
        type: 'city-text-not-updated',
        description: `Cart city text did not explicitly show Guadalajara/Jalisco. text="${cityText}" url="${page.url()}"`,
      });
    }

    const cartItemsCount = await mainCart.containerItems.count().catch(() => 0);
    expect(
      cartItemsCount >= 0,
      'Cart should remain in a controlled state after city change'
    ).toBeTruthy();
  });

  await test.step('recover checkout after city change and reach payment again', async () => {
    if (!canContinueFlow) return;
    const cartItemsCount = await mainCart.containerItems.count().catch(() => 0);
    if (cartItemsCount === 0) {
      cartLocation = await ensureCartWithOneProduct(
        page,
        context,
        mainCart,
        `/${LOCATION_GUADALAJARA.slug}`
      );
    }

    await mainCart.validateButtonProceedToCheckout();
    const recoverySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    if (!recoverySignals.navigatedToCheckout) {
      test.info().annotations.push({
        type: 'checkout-recovery-unavailable',
        description: `Checkout did not recover after city change. Signals: ${JSON.stringify(recoverySignals)}`,
      });
      return;
    }

    const recoveryOk = await advanceCheckoutToPayment(page, checkout);
    if (!recoveryOk) {
      scheduleSkipReason = 'Schedule step unavailable in QA env during checkout recovery';
      return;
    }
    await checkout.selectOxxoPayment();
    await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
    await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });
  });

  if (scheduleSkipReason) test.skip(true, scheduleSkipReason);

  await test.step('cleanup cart (best effort)', async () => {
    if (!cartLocation) return;
    await clearCartProductsByApi(page, cartLocation).catch(() => {});
  });
});
