const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const { catalogPath } = require('../../../helpers/routes.helper');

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

  return /checkout|payment|order|oxxo|shopping-cart/i.test(urlText);
}

// Objetivo:
// Validar idempotencia comercial en checkout OXXO.
// Aunque el usuario haga doble click en "Completar compra", el backend no debe
// procesar la finalización de compra más de una vez por endpoint.
test('@regression oxxo checkout should avoid double purchase on double-click', async ({ page }) => {
  test.setTimeout(300000);

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run OXXO double-submit regression.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);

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
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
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
    const entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    expect(
      entrySignals.navigatedToCheckout,
      `Checkout must open to validate OXXO double-submit contract. Signals: ${JSON.stringify(entrySignals)}`
    ).toBeTruthy();

    await expect(checkout.titleCheckout).toBeVisible({ timeout: 15000 });
    await checkout.validateVisibilityOfPhoneInput();
  });

  await test.step('fill phone and continue to shipping step', async () => {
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
        message: 'Phone input should keep exactly 10 valid digits before continuing',
      })
      .toBe(targetPhone);

    let shippingStepOpened = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      await clickSafe(checkout.nextButton);

      shippingStepOpened = await expect
        .poll(
          async () => {
            const shippingTitleVisible = await checkout.shippingAddress.isVisible().catch(() => false);
            const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
            const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
            const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
            return shippingTitleVisible || recipientNameVisible || recipientAddressVisible || changeButtonVisible;
          },
          { timeout: 6000, message: 'Checkout should advance to shipping step after phone confirmation' }
        )
        .toBeTruthy()
        .then(() => true)
        .catch(() => false);

      if (shippingStepOpened) {
        break;
      }

      await page.waitForTimeout(1000);
    }

    expect(shippingStepOpened, 'Checkout should advance to shipping step after phone confirmation').toBeTruthy();
  });

  await test.step('confirm saved address and continue to schedule step', async () => {
    const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
    const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
    const nextButtonEnabled = await checkout.nextButton.isEnabled().catch(() => false);

    expect(
      recipientNameVisible || recipientAddressVisible || nextButtonEnabled,
      'Shipping step should expose a selected address or allow continuing with next button'
    ).toBeTruthy();

    await clickSafe(checkout.nextButton);
  });

  await test.step('select a delivery schedule and continue to dedication step', async () => {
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
        const visible = await candidate.isVisible().catch(() => false);
        if (visible) {
          selectedScheduleLocator = candidate;
          break;
        }
      }

      if (!selectedScheduleLocator) {
        const canContinueToSchedule = await checkout.nextButton.isVisible().catch(() => false)
          && await checkout.nextButton.isEnabled().catch(() => false);
        if (canContinueToSchedule) {
          await clickSafe(checkout.nextButton);
        }
        await page.waitForTimeout(1200);
        continue;
      }

      await clickSafe(selectedScheduleLocator);
      await page.waitForTimeout(500);
      await clickSafe(checkout.nextButton);

      dedicationStepOpened = await expect
        .poll(
          async () => {
            const messageVisible = await checkout.messageTextarea.isVisible().catch(() => false);
            const signatureVisible = await checkout.signatureInput.isVisible().catch(() => false);
            const dedicationTitleVisible = await checkout.addMessage.isVisible().catch(() => false);
            return messageVisible || signatureVisible || dedicationTitleVisible;
          },
          { timeout: 7000, message: 'Checkout should open dedication step after selecting a schedule' }
        )
        .toBeTruthy()
        .then(() => true)
        .catch(() => false);

      if (dedicationStepOpened) {
        break;
      }

      await page.waitForTimeout(1200);
    }

    expect(dedicationStepOpened, 'Dedication step should be reachable after selecting a delivery schedule').toBeTruthy();
  });

  await test.step('fill dedication and continue to payment step', async () => {
    let dedicationInputsVisible = await checkout.messageTextarea.isVisible().catch(() => false);
    if (!dedicationInputsVisible) {
      await clickSafe(checkout.addMessage);
      dedicationInputsVisible = await checkout.messageTextarea.isVisible().catch(() => false);
    }

    await expect(checkout.messageTextarea).toBeVisible({ timeout: 10000 });
    await expect(checkout.signatureInput).toBeVisible({ timeout: 10000 });

    await checkout.messageTextarea.fill('Prueba Automatizada');
    await checkout.signatureInput.fill('Prueba QAGV');
    await clickSafe(checkout.nextButton);

    await expect(checkout.completeYouPayment).toBeVisible({ timeout: 10000 });
    await checkout.selectOxxoPayment();
  });

  await test.step('double click complete purchase and assert single backend processing', async () => {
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
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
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
    expect(
      successfulMutationResponses.length,
      `At least one successful purchase mutation should happen after complete purchase. Captured: ${JSON.stringify(purchaseMutationResponses)}`
    ).toBeGreaterThan(0);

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
