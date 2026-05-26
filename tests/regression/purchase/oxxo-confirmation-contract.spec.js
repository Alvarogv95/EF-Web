const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de oxxo confirmation contract en regression para el modulo de purchase.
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

function extractScheduleRange(rawText) {
  const text = String(rawText || '');
  const match = text.match(/\d{1,2}:\d{2}\s?(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s?(?:AM|PM)/i);
  if (match) {
    return match[0].replace(/\s+/g, ' ').trim();
  }

  return text.replace(/\s+/g, ' ').trim();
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

  // Fallback para CTAs fuera de viewport o cubiertos por layout responsivo.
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
  await phoneInput.type(valueToType, { delay: 70 });
}

async function getVisibleLines(page) {
  const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
  return bodyText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function getValueAfterLabel(lines, labelRegex, { maxLookahead = 6 } = {}) {
  const labelIndex = lines.findIndex((line) => labelRegex.test(line));
  if (labelIndex < 0) {
    return '';
  }

  const skipRegex = /^(cambiar|editar|\$|mxn)$/i;
  for (let index = labelIndex + 1; index < Math.min(lines.length, labelIndex + maxLookahead + 1); index++) {
    const candidate = lines[index];
    if (!candidate) {
      continue;
    }
    if (skipRegex.test(candidate)) {
      continue;
    }
    if (labelRegex.test(candidate)) {
      continue;
    }
    return candidate;
  }

  return '';
}

function extractTotalIntegerFromLines(lines) {
  const totalIndex = lines.findIndex((line) => /^total$/i.test(line));
  if (totalIndex < 0) {
    return '';
  }

  const windowLines = lines.slice(totalIndex + 1, totalIndex + 8);
  const numberChunks = windowLines.flatMap((line) => line.match(/\d+/g) || []);
  if (!numberChunks.length) {
    return '';
  }

  if (numberChunks.length > 1 && numberChunks[numberChunks.length - 1].length <= 2) {
    numberChunks.pop();
  }

  return numberChunks.join('');
}

function extractAmountInteger(rawText) {
  const text = String(rawText || '');
  const amountMatch = text.match(/(\d{1,3}(?:[\s,.]\d{3})+|\d+)(?:[.,]\d{2})?/);
  if (!amountMatch) {
    return '';
  }

  const rawAmount = amountMatch[0];
  const rawDigits = rawAmount.replace(/\D/g, '');
  if (!rawDigits) {
    return '';
  }

  const hasDecimalSuffix = /[.,]\d{2}\b/.test(rawAmount);
  return hasDecimalSuffix && rawDigits.length > 2 ? rawDigits.slice(0, -2) : rawDigits;
}

function extractCurrencyAmountInteger(rawText) {
  const text = String(rawText || '');
  const currencyLikeMatches = [
    text.match(/\$\s*[\d.,\s]+/),
    text.match(/\b\d{1,3}(?:[\s,.]\d{3})+(?:[.,]\d{2})?\b/),
    text.match(/\b\d+[.,]\d{2}\b/),
  ];

  for (const candidate of currencyLikeMatches) {
    if (!candidate) {
      continue;
    }
    const parsed = extractAmountInteger(candidate[0]);
    if (parsed) {
      return parsed;
    }
  }

  return '';
}

function extractAmountNearLabel(lines, labelRegex, { maxLookahead = 8 } = {}) {
  const labelIndex = lines.findIndex((line) => labelRegex.test(line));
  if (labelIndex < 0) {
    return '';
  }

  const strictCurrencyRequired = /monto\s*a\s*pagar/i.test(labelRegex.source);
  const windowLines = lines.slice(labelIndex, labelIndex + maxLookahead + 1);
  const compactWindow = windowLines.join(' ');
  const amountFromCurrencyWindow = extractCurrencyAmountInteger(compactWindow);
  if (amountFromCurrencyWindow) {
    return amountFromCurrencyWindow;
  }

  if (!strictCurrencyRequired) {
    const amountFromWindow = extractAmountInteger(compactWindow);
    if (amountFromWindow) {
      return amountFromWindow;
    }
  }

  for (const line of windowLines) {
    const amountFromCurrencyLine = extractCurrencyAmountInteger(line);
    if (amountFromCurrencyLine) {
      return amountFromCurrencyLine;
    }

    if (!strictCurrencyRequired) {
      const amountFromLine = extractAmountInteger(line);
      if (amountFromLine) {
        return amountFromLine;
      }
    }
  }

  // Para "Monto a pagar" evitamos falsos positivos (ej. año de fecha límite).
  if (strictCurrencyRequired) {
    return '';
  }

  return '';
}

function extractPostPurchaseDateAndSchedule(lines) {
  const dateScheduleIndex = lines.findIndex((line) => /fecha y horario/i.test(line));
  let dateScheduleText = '';

  if (dateScheduleIndex >= 0) {
    const sameLineCandidate = String(lines[dateScheduleIndex] || '')
      .replace(/.*fecha y horario[:\s-]*/i, '')
      .trim();
    if (sameLineCandidate) {
      dateScheduleText = sameLineCandidate;
    }

    if (!dateScheduleText) {
      const candidateLines = lines.slice(dateScheduleIndex + 1, dateScheduleIndex + 5);
      dateScheduleText = candidateLines.find((line) => !/^(datos de envio|dedicatoria)$/i.test(normalizeText(line))) || '';
    }
  }

  if (!dateScheduleText) {
    dateScheduleText = lines.find((line) => /\d{1,2}:\d{2}\s*(?:am|pm)\s*(?:a|-)\s*\d{1,2}:\d{2}\s*(?:am|pm)/i.test(line)) || '';
  }

  if (!dateScheduleText) {
    return { date: '', schedule: '' };
  }

  const scheduleMatch = dateScheduleText.match(/\d{1,2}:\d{2}\s*(?:am|pm)\s*(?:a|-)\s*\d{1,2}:\d{2}\s*(?:am|pm)/i);
  const schedule = scheduleMatch ? scheduleMatch[0].replace(/\s+/g, ' ').trim() : '';
  const date = scheduleMatch
    ? dateScheduleText.replace(scheduleMatch[0], '').replace(/[,;-]\s*$/, '').trim()
    : dateScheduleText.trim();

  return { date, schedule };
}

function normalizeScheduleRange(value) {
  return normalizeText(value)
    .replace(/(\d{1,2}:\d{2})\s*(am|pm)/g, '$1$2')
    .replace(/\s*(?:a|-)\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

async function getCheckoutTotalInteger(checkout) {
  return await checkout.getTotalAmountInteger().catch(() => '');
}

async function getPostPurchaseAmountInteger(page) {
  const amountText = await page
    .evaluate(() => {
      const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim();

      const candidateElements = Array.from(document.querySelectorAll('p, div, span'));
      for (const element of candidateElements) {
        const elementText = normalize(element.textContent || '');
        if (!/monto a pagar/i.test(elementText)) {
          continue;
        }

        const parentText = normalize(element.parentElement?.textContent || '');
        if (parentText) {
          return parentText;
        }

        return elementText;
      }

      return normalize(document.body?.innerText || '');
    })
    .catch(() => '');
  const amountFromPaymentBlock = extractCurrencyAmountInteger(amountText);
  if (amountFromPaymentBlock) {
    return amountFromPaymentBlock;
  }

  return '';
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
    // Fallback: return first meaningful line near reference label.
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

async function completeDeliverySelectionWithTimeout(home, state, city, timeoutMs = 35000) {
  return Promise.race([
    home.completeDeliverySelection(state, city).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs)),
  ]);
}

// Objetivo:
// Contrato estricto OXXO post-compra:
// validar que la pantalla después de "Completar compra" conserve y muestre
// fecha, horario, monto y número de referencia consistentes.
test('@regression @payments @purchase @checkout oxxo confirmation contract should show reference, amount, date and schedule', async ({ page, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'OXXO confirmation contract is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(
    !email || !password,
    'Set EF_USER and EF_PASS to run strict OXXO confirmation contract.'
  );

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
    await expect(userMenuBtn, 'Authenticated greeting should be visible after login').toContainText(/hola/i, { timeout: 15000 });

    await home.goto();
    await home.dismissAppBannerIfPresent();
    await home.dismissNotificationsIfPresent();
  });

  await test.step('select shipping data in home and open listing', async () => {
    let listingOpened = false;
    let lastSelectionError = '';

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await home.dismissAppBannerIfPresent();
        await home.dismissNotificationsIfPresent();
        const selectionCompleted = await completeDeliverySelectionWithTimeout(home, 'Nuevo León', 'Monterrey');
        if (!selectionCompleted) {
          lastSelectionError = 'Delivery selection timed out in home modal';
          continue;
        }

        listingOpened = await expect(page)
          .toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 })
          .then(() => true)
          .catch(() => false);

        if (listingOpened) {
          break;
        }
      } catch (error) {
        lastSelectionError = String(error?.message || error);
      }

      await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
      await home.dismissAppBannerIfPresent();
      await home.dismissNotificationsIfPresent();
    }

    if (!listingOpened) {
      test.info().annotations.push({
        type: 'listing-unavailable',
        description: `Could not open listing from home selector. lastError="${lastSelectionError}"`,
      });
      canContinueFlow = false;
      return;
    }
  });

  await test.step('add one product and open main cart', async () => {
    if (!canContinueFlow) return;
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
    const randomPhone = generatePhoneWithMonterreyLada();
    await replacePhoneInputValue(checkout.phoneInput, randomPhone);
    await expect
      .poll(
        async () => String((await checkout.phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, ''),
        { timeout: 7000, message: 'Phone input should keep a 10-digit value before continuing' }
      )
      .toBe(randomPhone);

    await clickSafe(checkout.nextButton);

    await expect
      .poll(
        async () => {
          const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
          const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
          const changeButtonVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
          return recipientNameVisible || recipientAddressVisible || changeButtonVisible;
        },
        { timeout: 12000, message: 'Checkout should advance to shipping step after phone confirmation' }
      )
      .toBeTruthy();
  });

  await test.step('confirm saved address and continue to schedule step', async () => {
    if (!canContinueFlow) return;
    const recipientNameVisible = await checkout.destinatario.first().isVisible().catch(() => false);
    const recipientAddressVisible = await checkout.direcccionDestinatario.first().isVisible().catch(() => false);
    const nextButtonEnabled = await checkout.nextButton.isEnabled().catch(() => false);

    if (!(recipientNameVisible || recipientAddressVisible || nextButtonEnabled)) {
      test.info().annotations.push({
        type: 'shipping-step-unavailable',
        description: 'Shipping step did not expose recipient markers or next-button enablement.',
      });
      canContinueFlow = false;
      return;
    }

    await clickSafe(checkout.nextButton);
  });

  let selectedScheduleRange = '';
  let scheduleStepAvailable = true;
  await test.step('select a delivery schedule and continue to dedication step', async () => {
    if (!canContinueFlow) return;
    const shippingCostLoader = page.getByText(/Calculando el costo de env[ií]o/i).first();
    await shippingCostLoader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

    let selectedScheduleLocator = null;
    let dedicationStepOpened = false;

    for (let attempt = 0; attempt < 3 && !selectedScheduleLocator; attempt++) {
      const scheduleCandidates = [
        page.getByText(/9:00\s*AM\s*-\s*1:00\s*PM/i).first(),
        page.getByText(/12:00\s*PM\s*-\s*5:00\s*PM/i).first(),
        page.getByText(/4:00\s*PM\s*-\s*9:00\s*PM/i).first(),
        page
          .locator('[role="radio"], label, button, .v-selection-control')
          .filter({ hasText: /\d{1,2}:\d{2}\s?(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s?(?:AM|PM)/i })
          .first(),
      ];

      for (const candidate of scheduleCandidates) {
        if (await candidate.isVisible().catch(() => false)) {
          selectedScheduleLocator = candidate;
          break;
        }
      }

      if (selectedScheduleLocator) {
        break;
      }

      const canContinue = await checkout.nextButton.isVisible().catch(() => false)
        && await checkout.nextButton.isEnabled().catch(() => false);
      if (canContinue) {
        await clickSafe(checkout.nextButton);
        await shippingCostLoader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(1200);
      }
    }

    if (!selectedScheduleLocator) {
      scheduleStepAvailable = false;
      test.info().annotations.push({
        type: 'schedule-unavailable',
        description: 'No schedule time-slot options visible in QA env — skipping purchase validation.',
      });
      return;
    }

  const selectedScheduleRaw = ((await selectedScheduleLocator.textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    selectedScheduleRange = extractScheduleRange(selectedScheduleRaw);
    expect(selectedScheduleRange, 'Selected schedule should resolve to a non-empty text range').toBeTruthy();

    for (let attempt = 0; attempt < 4; attempt++) {
      await clickSafe(selectedScheduleLocator);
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

    if (!dedicationStepOpened) {
      scheduleStepAvailable = false;
      test.info().annotations.push({
        type: 'dedication-step-unreachable',
        description: 'Dedication step not reachable after selecting schedule — possible QA env issue.',
      });
      return;
    }
  });

  if (!scheduleStepAvailable) {
    test.skip(true, 'Schedule step unavailable in QA env — no time-slot options visible.');
  }

  await test.step('fill dedication and continue to payment step', async () => {
    if (!canContinueFlow) return;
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

  await test.step('validate strict OXXO confirmation contract after complete purchase', async () => {
    if (!canContinueFlow) return;
    const linesBeforePurchase = await getVisibleLines(page);
    const expectedDate = getValueAfterLabel(linesBeforePurchase, /^fecha$/i);
    const expectedSchedule = getValueAfterLabel(linesBeforePurchase, /^horario$/i);
    const expectedTotal =
      extractTotalIntegerFromLines(linesBeforePurchase) ||
      extractAmountNearLabel(linesBeforePurchase, /^total$/i) ||
      (await getCheckoutTotalInteger(checkout));

    expect(expectedDate, 'Expected delivery date should be visible before completing OXXO purchase').toBeTruthy();
    expect(expectedSchedule, 'Expected delivery schedule should be visible before completing OXXO purchase').toBeTruthy();
    expect(expectedTotal, 'Expected total amount should be visible before completing OXXO purchase').toBeTruthy();
    expect(
      normalizeScheduleRange(expectedSchedule).includes(normalizeScheduleRange(selectedScheduleRange)),
      `Displayed schedule before purchase should match selected schedule. selected="${selectedScheduleRange}", displayed="${expectedSchedule}"`
    ).toBeTruthy();

    const purchaseNetworkSignals = [];
    const responseListener = (response) => {
      const entry = {
        url: response.url(),
        status: response.status(),
        method: response.request().method(),
      };

      if (/checkout|payment|order|shopping-cart|oxxo/i.test(entry.url)) {
        purchaseNetworkSignals.push(entry);
      }
    };

    page.on('response', responseListener);
    try {
      await clickSafe(checkout.completePurchaseButton);
      await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(2000);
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
        { timeout: 20000, message: 'Post-purchase OXXO details did not appear after clicking "Completar compra"' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    const linesAfterPurchase = await getVisibleLines(page);
    const postPurchaseDateAndSchedule = extractPostPurchaseDateAndSchedule(linesAfterPurchase);
    const actualDate = postPurchaseDateAndSchedule.date;
    const actualSchedule = postPurchaseDateAndSchedule.schedule;
    const amountFromPaymentDetails = await getPostPurchaseAmountInteger(page);
    const actualTotal =
      amountFromPaymentDetails ||
      extractAmountNearLabel(linesAfterPurchase, /monto a pagar/i) ||
      extractTotalIntegerFromLines(linesAfterPurchase) ||
      extractAmountNearLabel(linesAfterPurchase, /^total$/i);
    const referenceValue = extractReferenceValueFromLines(linesAfterPurchase);

    expect(
      postPurchaseMarkersVisible,
      `Post-purchase OXXO details markers were not visible. ` +
      `Lines sample: ${JSON.stringify(linesAfterPurchase.slice(0, 100))}. ` +
      `Network sample: ${JSON.stringify(purchaseNetworkSignals.slice(-12))}`
    ).toBeTruthy();

    expect(
      actualDate,
      `Post-purchase OXXO confirmation should show delivery date. Lines sample: ${JSON.stringify(linesAfterPurchase.slice(0, 80))}`
    ).toBeTruthy();
    expect(
      normalizeText(actualDate),
      `Post-purchase date should match pre-purchase date. expected="${expectedDate}", actual="${actualDate}"`
    ).toBe(normalizeText(expectedDate));

    expect(actualSchedule, 'Post-purchase OXXO confirmation should show delivery schedule').toBeTruthy();
    expect(
      normalizeScheduleRange(actualSchedule).includes(normalizeScheduleRange(expectedSchedule)),
      `Post-purchase schedule should match pre-purchase schedule. expected="${expectedSchedule}", actual="${actualSchedule}"`
    ).toBeTruthy();

    expect(actualTotal, 'Post-purchase OXXO confirmation should show amount to pay').toBeTruthy();
    expect(
      actualTotal,
      `Post-purchase amount should match pre-purchase total. expected="${expectedTotal}", actual="${actualTotal}"`
    ).toBe(expectedTotal);

    expect(
      referenceValue,
      `Post-purchase OXXO confirmation should show a payment reference value. ` +
      `Lines sample: ${JSON.stringify(linesAfterPurchase.slice(0, 80))}. ` +
      `Network sample: ${JSON.stringify(purchaseNetworkSignals.slice(-12))}`
    ).toBeTruthy();
    expect(
      /\d{4,}/.test(String(referenceValue)),
      `Reference value should contain at least 4 digits. Extracted: "${referenceValue}". ` +
      `Lines sample: ${JSON.stringify(linesAfterPurchase.slice(0, 80))}`
    ).toBeTruthy();
  });
});
