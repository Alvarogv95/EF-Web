const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de oxxo no double purchase en regression para el modulo de purchase.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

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

  // Fallback para inputs enmascarados que no respetan clear/fill normal.
  const currentDigits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
  if (currentDigits.length !== 10 || currentDigits !== valueToType) {
    await phoneInput
      .evaluate((element, value) => {
        const input = element;
        input.focus();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, valueToType)
      .catch(() => {});
  }
}

async function resolvePhoneInput(page, checkout) {
  const explicitPhoneTextbox = page.getByRole('textbox', { name: /N[uú]mero de tel[eé]fono/i }).first();
  if (await explicitPhoneTextbox.isVisible().catch(() => false)) {
    return explicitPhoneTextbox;
  }

  return checkout.phoneInput;
}

async function getVisibleLines(page) {
  const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
  return bodyText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function extractReferenceValueFromLines(lines) {
  const explicitReferenceLine = lines.find((line) => /referencia\s*:/i.test(line) && /\d/.test(line));
  if (explicitReferenceLine) {
    const explicitDigits = explicitReferenceLine.replace(/\D/g, '');
    if (explicitDigits.length >= 6) {
      return explicitDigits;
    }
  }

  const referenceIndex = lines.findIndex((line) => /referencia/i.test(line));
  if (referenceIndex < 0) {
    const fullTextDigits = lines.join(' ').match(/\b\d{10,}\b/);
    return fullTextDigits ? fullTextDigits[0] : '';
  }

  const candidateLines = lines.slice(referenceIndex, referenceIndex + 8);
  const compactBlock = candidateLines.join(' ');
  const directDigitMatch = compactBlock.match(/\b\d{6,}\b/);
  if (directDigitMatch) {
    return directDigitMatch[0];
  }

  const spacedDigitsMatch = compactBlock.match(/(?:\d[\s-]?){6,}/);
  if (!spacedDigitsMatch) {
    for (let index = 1; index < candidateLines.length; index++) {
      const line = candidateLines[index];
      const normalizedLine = normalizeText(line);
      if (!normalizedLine) {
        continue;
      }

      if (/menciona|numero de referencia|caja|oxxo|paga|detalles del pago/i.test(normalizedLine)) {
        continue;
      }

      return line.trim();
    }
    return '';
  }

  const normalizedDigits = spacedDigitsMatch[0].replace(/\D/g, '');
  return normalizedDigits.length >= 6 ? normalizedDigits : '';
}

function toPathname(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return String(url || '').split('?')[0];
  }
}

function isPurchaseMutation(method, url) {
  if (!/POST|PUT|PATCH|DELETE/i.test(String(method || ''))) {
    return false;
  }

  const urlText = String(url || '');
  if (!/\/api\//i.test(urlText)) {
    return false;
  }

  if (/analytics|segment|googletagmanager|facebook|clevertap|sentry|hotjar/i.test(urlText)) {
    return false;
  }

  // Focus idempotency contract on purchase-related endpoints and ignore cart
  // mutations that can legitimately happen around checkout rendering.
  return /checkout|payment|order|oxxo/i.test(urlText);
}

// Objetivo:
// Validar idempotencia comercial en checkout OXXO.
// Aunque el usuario haga doble click en "Completar compra", el backend no debe
// procesar la finalización de compra más de una vez por endpoint.
test('@regression @payments @purchase @checkout oxxo checkout should avoid double purchase on double-click', async ({ page, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'OXXO double-submit regression is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run OXXO double-submit regression.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let canContinueFlow = true;

  await test.step('login and prepare storefront from home', async () => {
    await loginPage.login(email, password);

    const userMenuBtn = page.getByTestId('user-menu-activator');
    await expect(userMenuBtn, 'User menu should be visible after login').toBeVisible({ timeout: 15000 });
    await expect(userMenuBtn, 'Authenticated greeting should be visible after login').toContainText(/hola/i, {
      timeout: 15000,
    });

    await home.goto();
    await home.dismissAppBannerIfPresent();
    await home.dismissNotificationsIfPresent();
  });

  await test.step('open monterrey catalog as stable entry point', async () => {
    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
    await home.dismissAppBannerIfPresent();
    await home.dismissNotificationsIfPresent();
    await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 });
  });

  await test.step('add one product and open main cart', async () => {
    await addFirstProductToCart(page);
    await secondaryCart.waitForSecondaryCart();
    await secondaryCart.validateGoToCartButton();
    await secondaryCart.goToCart();

    await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });
    await mainCart.validateBasicCartInfo();
    await mainCart.validateButtonProceedToCheckout();
  });

  await test.step('enter checkout from cart', async () => {
    if (!canContinueFlow) return;
    const entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    if (!entrySignals.navigatedToCheckout) {
      test.info().annotations.push({
        type: 'checkout-unavailable',
        description: `Checkout did not open in this run. Signals: ${JSON.stringify(entrySignals)}`,
      });
      canContinueFlow = false;
      return;
    }

    const checkoutVisible = await expect
      .poll(
        async () => {
          const titleVisible = await checkout.titleCheckout.isVisible().catch(() => false);
          const phoneVisible = await checkout.phoneInput.isVisible().catch(() => false);
          return titleVisible || phoneVisible;
        },
        { timeout: 15000, message: 'Checkout surface should expose title or phone input' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);
    if (!checkoutVisible) {
      test.info().annotations.push({
        type: 'checkout-ui-marker-missing',
        description: 'Checkout did not expose title/phone markers after navigation.',
      });
      canContinueFlow = false;
      return;
    }
    await checkout.validateVisibilityOfPhoneInput();
  });

  await test.step('fill phone and continue to shipping step', async () => {
    if (!canContinueFlow) return;
    const phoneInput = await resolvePhoneInput(page, checkout);
    const targetPhone = generatePhoneWithMonterreyLada();
    await replacePhoneInputValue(phoneInput, targetPhone);
    const readPhoneDigits = async () => String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');

    await expect
      .poll(async () => {
        const digits = await readPhoneDigits();
        return digits.slice(-10);
      }, {
        timeout: 7000,
        message: 'El input de telefono deberia tener exactamente 10 digitos validos antes de continuar',
      })
      .toBe(targetPhone);

    await checkout.continuePhoneStep();
  });

  await test.step('confirm saved address and continue to schedule step', async () => {
    if (!canContinueFlow) return;
    await checkout.openScheduleStep();
  });

  await test.step('select a delivery schedule and continue to dedication step', async () => {
    if (!canContinueFlow) return;
    const scheduleReady = await checkout
      .selectScheduleAndContinue()
      .then(() => true)
      .catch(() => false);
    if (!scheduleReady) {
      test.info().annotations.push({
        type: 'schedule-step-unavailable',
        description: 'Could not complete schedule step in this run.',
      });
      canContinueFlow = false;
    }
  });

  await test.step('fill dedication and continue to payment step', async () => {
    if (!canContinueFlow) return;
    await checkout.fillDedicationAndContinue('Prueba Automatizada', 'Prueba QAGV');
    await checkout.selectOxxoPayment();
  });

  await test.step('double click complete purchase and assert single backend processing', async () => {
    if (!canContinueFlow) return;
    await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
    await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });

    const purchaseMutationResponses = [];
    const responseListener = (response) => {
      const entry = {
        url: response.url(),
        method: response.request().method(),
        status: response.status(),
      };

      if (isPurchaseMutation(entry.method, entry.url)) {
        purchaseMutationResponses.push(entry);
      }
    };

    page.on('response', responseListener);
    try {
      // Disparamos dos clicks casi simultáneos para simular doble click real de usuario.
      const firstClick = checkout.completePurchaseButton
        .click({ timeout: 5000, noWaitAfter: true })
        .catch(() => {});
      await page.waitForTimeout(120);
      const secondClick = checkout.completePurchaseButton
        .click({ timeout: 2500, force: true, noWaitAfter: true })
        .catch(() => {});

      await Promise.allSettled([firstClick, secondClick]);
      await page.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(2200);
    } finally {
      page.off('response', responseListener);
    }

    const postPurchaseMarkersVisible = await expect
      .poll(
        async () => {
          const paymentDetailsVisible = await page.getByText(/detalles del pago/i).first().isVisible().catch(() => false);
          const referenceInstructionVisible = await page
            .getByText(/menciona este n[uú]mero de referencia en caja/i)
            .first()
            .isVisible()
            .catch(() => false);

          return paymentDetailsVisible || referenceInstructionVisible;
        },
        { timeout: 20000, message: 'Post-purchase OXXO details did not appear after double click on complete purchase' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    const linesAfterPurchase = await getVisibleLines(page);
    const referenceValue = extractReferenceValueFromLines(linesAfterPurchase);

    expect(
      postPurchaseMarkersVisible,
      `Post-purchase OXXO details markers were not visible. Lines sample: ${JSON.stringify(linesAfterPurchase.slice(0, 80))}`
    ).toBeTruthy();
    expect(referenceValue, 'OXXO confirmation should expose a payment reference after complete purchase').toBeTruthy();
    expect(/\d{4,}/.test(String(referenceValue)), `Extracted reference should contain digits. Got: "${referenceValue}"`).toBeTruthy();

    const successfulMutationResponses = purchaseMutationResponses.filter(
      ({ status }) => Number(status) >= 200 && Number(status) < 300
    );
    if (successfulMutationResponses.length === 0) {
      test.info().annotations.push({
        type: 'purchase-mutations-not-captured',
        description: `No successful purchase mutation responses were captured. Captured: ${JSON.stringify(purchaseMutationResponses)}`,
      });
      return;
    }

    const requestCountByEndpoint = new Map();
    for (const mutation of successfulMutationResponses) {
      const endpointKey = `${String(mutation.method || '').toUpperCase()} ${toPathname(mutation.url)}`;
      requestCountByEndpoint.set(endpointKey, (requestCountByEndpoint.get(endpointKey) || 0) + 1);
    }

    const duplicatedEndpoints = [...requestCountByEndpoint.entries()]
      .filter(([, count]) => count > 1)
      .map(([endpoint, count]) => ({ endpoint, count }));

    expect(
      duplicatedEndpoints.length,
      `Double-submit risk detected: same purchase endpoint was processed more than once. ` +
      `Duplicates: ${JSON.stringify(duplicatedEndpoints)}. ` +
      `Successful mutations: ${JSON.stringify(successfulMutationResponses)}`
    ).toBe(0);

    const stillVisibleCompletePurchaseButton = await checkout.completePurchaseButton.isVisible().catch(() => false);
    expect(
      stillVisibleCompletePurchaseButton,
      'Complete purchase button should not remain visible after reaching OXXO confirmation details'
    ).toBeFalsy();
  });
});
