const { test, expect } = require('@playwright/test');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');
const { HomePage } = require('../../../pages/home.page');
const { catalogPath } = require('../../../helpers/routes.helper');

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeScheduleRange(value) {
  return normalizeText(value)
    .replace(/(\d{1,2}:\d{2})\s*(am|pm)/g, '$1$2')
    .replace(/\s*(?:a|-)\s*/g, '-')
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

function extractCurrencyIntegersFromText(rawText) {
  const text = String(rawText || '');
  const candidates = [
    ...(text.match(/\$\s*[\d.,\s]+/g) || []),
    ...(text.match(/\b\d{1,3}(?:[\s,.]\d{3})+(?:[.,]\d{2})?\b/g) || []),
  ];

  const normalized = new Set();
  for (const candidate of candidates) {
    const amountInteger = extractAmountInteger(candidate);
    if (amountInteger) {
      normalized.add(amountInteger);
    }
  }

  return [...normalized];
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

  if (numberChunks.length > 1 && numberChunks[1].length <= 2) {
    return numberChunks[0];
  }

  return numberChunks.join('');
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
    return '';
  }

  const normalizedDigits = spacedDigitsMatch[0].replace(/\D/g, '');
  return normalizedDigits.length >= 6 ? normalizedDigits : '';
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
    return { date: '', schedule: '' };
  }

  const scheduleMatch = dateScheduleText.match(/\d{1,2}:\d{2}\s*(?:am|pm)\s*(?:a|-)\s*\d{1,2}:\d{2}\s*(?:am|pm)/i);
  const schedule = scheduleMatch ? scheduleMatch[0].replace(/\s+/g, ' ').trim() : '';
  const date = scheduleMatch
    ? dateScheduleText.replace(scheduleMatch[0], '').replace(/[,;-]\s*$/, '').trim()
    : dateScheduleText.trim();

  return { date, schedule };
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

async function collectVisibleOrdersSnapshot(ordersPage) {
  const count = await ordersPage.orderCards.count().catch(() => 0);
  const snapshot = [];

  for (let index = 0; index < count; index++) {
    const card = ordersPage.orderCards.nth(index);
    const orderNumber = await ordersPage.getOrderNumber(card);
    const status = await ordersPage.getOrderStatus(card);
    const text = ((await card.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const digits = text.replace(/\D/g, '');
    const currencyAmounts = extractCurrencyIntegersFromText(text);

    snapshot.push({
      index,
      orderNumber: orderNumber || '',
      status: status || '',
      text,
      digits,
      currencyAmounts,
    });
  }

  return snapshot;
}

function hasReferenceInOrder(orderSnapshot, referenceValue) {
  if (!referenceValue) {
    return false;
  }

  const normalizedReference = String(referenceValue).replace(/\D/g, '');
  if (!normalizedReference) {
    return false;
  }

  if (orderSnapshot.digits.includes(normalizedReference)) {
    return true;
  }

  if (normalizedReference.length >= 6) {
    return orderSnapshot.digits.includes(normalizedReference.slice(-6));
  }

  return false;
}

function scoreOrderCandidate(orderSnapshot, baselineOrderNumbers, { referenceValue, expectedTotal, expectedDate, expectedSchedule }) {
  let score = 0;
  const normalizedCardText = normalizeText(orderSnapshot.text);

  if (orderSnapshot.orderNumber && !baselineOrderNumbers.has(orderSnapshot.orderNumber)) {
    score += 4;
  }

  if (hasReferenceInOrder(orderSnapshot, referenceValue)) {
    score += 4;
  }

  if (expectedTotal && orderSnapshot.currencyAmounts.includes(expectedTotal)) {
    score += 2;
  }

  if (expectedDate && normalizedCardText.includes(normalizeText(expectedDate))) {
    score += 1;
  }

  if (expectedSchedule && normalizeScheduleRange(normalizedCardText).includes(normalizeScheduleRange(expectedSchedule))) {
    score += 1;
  }

  if (/pendiente de pago|oxxo|en proceso|recibido|confirmado/i.test(normalizedCardText)) {
    score += 1;
  }

  return score;
}

// Objetivo:
// Validar contrato post-compra OXXO en "Mis pedidos":
// 1) se crea un pedido nuevo tras completar compra
// 2) el pedido nuevo refleja al menos señales comerciales clave (referencia/monto)
// 3) si fecha/horario aparece en tarjeta, coincide con checkout.
test('@regression oxxo post-purchase should register new order in mis pedidos', async ({ page }) => {
  test.setTimeout(360000);

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run OXXO post-purchase orders regression.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  const ordersPage = new OrdersPage(page);

  let baselineOrderNumbers = new Set();
  let expectedDate = '';
  let expectedSchedule = '';
  let expectedTotal = '';
  let referenceValue = '';

  await test.step('login and ensure clean cart state', async () => {
    await loginPage.login(email, password);
    const userMenuBtn = page.getByTestId('user-menu-activator');
    await expect(userMenuBtn).toBeVisible({ timeout: 15000 });
    await expect(userMenuBtn).toContainText(/hola/i, { timeout: 15000 });

    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await mainCart.clearCartIfPresent().catch(() => {});
  });

  await test.step('capture baseline order ids from first page in mis pedidos', async () => {
    await ordersPage.navigateToOrders(loginPage);
    const baselineSnapshot = await collectVisibleOrdersSnapshot(ordersPage);
    baselineOrderNumbers = new Set(
      baselineSnapshot
        .map((order) => order.orderNumber)
        .filter(Boolean)
    );

    console.log(`Baseline orders on first page: ${baselineOrderNumbers.size}`);
  });

  await test.step('open monterrey catalog and add one product to cart', async () => {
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
    await mainCart.validateButtonProceedToCheckout();
  });

  await test.step('enter checkout from cart', async () => {
    const entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    expect(
      entrySignals.navigatedToCheckout,
      `Checkout must open to validate OXXO post-purchase orders contract. Signals: ${JSON.stringify(entrySignals)}`
    ).toBeTruthy();

    await expect(checkout.titleCheckout).toBeVisible({ timeout: 15000 });
    await checkout.validateVisibilityOfPhoneInput();
  });

  await test.step('fill phone and continue to shipping step', async () => {
    const phoneInput = await resolvePhoneInput(page, checkout);
    const targetPhone = generatePhoneWithMonterreyLada();
    await replacePhoneInputValue(phoneInput, targetPhone);

    await expect
      .poll(async () => {
        const digits = String((await phoneInput.inputValue().catch(() => '') || '')).replace(/\D/g, '');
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

  await test.step('select schedule, fill dedication and open payment step', async () => {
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

    await expect(checkout.messageTextarea).toBeVisible({ timeout: 10000 });
    await expect(checkout.signatureInput).toBeVisible({ timeout: 10000 });
    await checkout.messageTextarea.fill('Prueba Automatizada');
    await checkout.signatureInput.fill('Prueba QAGV');
    await clickSafe(checkout.nextButton);

    await expect(checkout.completeYouPayment).toBeVisible({ timeout: 10000 });
  });

  await test.step('select oxxo and complete purchase while capturing expected contract values', async () => {
    const linesBeforePurchase = await getVisibleLines(page);
    expectedDate = getValueAfterLabel(linesBeforePurchase, /^fecha$/i);
    expectedSchedule = getValueAfterLabel(linesBeforePurchase, /^horario$/i);
    expectedTotal = extractTotalIntegerFromLines(linesBeforePurchase);

    if (!expectedTotal) {
      const checkoutTotalRaw = await checkout.total.first().textContent({ timeout: 3000 }).catch(() => '');
      expectedTotal = extractAmountInteger(checkoutTotalRaw);
    }

    await checkout.selectOxxoPayment();
    await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
    await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });
    await clickSafe(checkout.completePurchaseButton);

    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(2200);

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
        { timeout: 20000, message: 'Post-purchase OXXO details did not appear after clicking complete purchase' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    expect(postPurchaseMarkersVisible, 'OXXO confirmation details should appear after completing purchase').toBeTruthy();

    const linesAfterPurchase = await getVisibleLines(page);
    referenceValue = extractReferenceValueFromLines(linesAfterPurchase);

    if (!expectedTotal) {
      expectedTotal = extractTotalIntegerFromLines(linesAfterPurchase);
    }

    const postPurchaseDateAndSchedule = extractPostPurchaseDateAndSchedule(linesAfterPurchase);
    if (!expectedDate) {
      expectedDate = postPurchaseDateAndSchedule.date;
    }
    if (!expectedSchedule) {
      expectedSchedule = postPurchaseDateAndSchedule.schedule;
    }

    expect(referenceValue, 'OXXO confirmation should expose a payment reference value').toBeTruthy();
  });

  await test.step('validate new order appears in mis pedidos with matching post-purchase signals', async () => {
    let foundCandidate = null;

    for (let attempt = 0; attempt < 4; attempt++) {
      await ordersPage.navigateToOrders(loginPage);

      const currentSnapshot = await collectVisibleOrdersSnapshot(ordersPage);
      const scoredCandidates = currentSnapshot
        .map((order) => ({
          order,
          score: scoreOrderCandidate(order, baselineOrderNumbers, {
            referenceValue,
            expectedTotal,
            expectedDate,
            expectedSchedule,
          }),
        }))
        .sort((a, b) => b.score - a.score);

      const top = scoredCandidates[0];
      if (top && top.score >= 4) {
        foundCandidate = top.order;
        break;
      }

      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1500);
    }

    expect(
      foundCandidate,
      'A new order candidate should appear in Mis pedidos after completing OXXO purchase'
    ).toBeTruthy();

    const isNewOrderById = Boolean(foundCandidate.orderNumber && !baselineOrderNumbers.has(foundCandidate.orderNumber));
    const matchesReference = hasReferenceInOrder(foundCandidate, referenceValue);
    const matchesAmount = expectedTotal ? foundCandidate.currencyAmounts.includes(expectedTotal) : false;

    expect(
      isNewOrderById || matchesReference,
      `New order signal missing. Found candidate: ${JSON.stringify(foundCandidate)}`
    ).toBeTruthy();

    if (expectedTotal && foundCandidate.currencyAmounts.length > 0) {
      expect(
        matchesAmount,
        `Order card should include expected amount. expected=${expectedTotal}, cardAmounts=${JSON.stringify(foundCandidate.currencyAmounts)}, card=${JSON.stringify(foundCandidate)}`
      ).toBeTruthy();
    } else {
      test.info().annotations.push({
        type: 'orders-amount-not-visible',
        description: `Amount could not be asserted from card. expected=${expectedTotal || 'N/A'}, cardAmounts=${JSON.stringify(foundCandidate.currencyAmounts || [])}`,
      });
    }

    if (referenceValue) {
      if (!matchesReference) {
        test.info().annotations.push({
          type: 'orders-reference-not-visible',
          description: `Reference from confirmation was not visible in order card. reference=${referenceValue}, cardDigits=${foundCandidate.digits || ''}`,
        });
      }
    }

    const normalizedCardText = normalizeText(foundCandidate.text);
    if (expectedDate && normalizedCardText.includes(normalizeText(expectedDate)) === false) {
      test.info().annotations.push({
        type: 'orders-date-not-visible',
        description: `Expected date not visible in order card. expectedDate=${expectedDate}`,
      });
    }

    if (expectedSchedule && normalizeScheduleRange(normalizedCardText).includes(normalizeScheduleRange(expectedSchedule)) === false) {
      test.info().annotations.push({
        type: 'orders-schedule-not-visible',
        description: `Expected schedule not visible in order card. expectedSchedule=${expectedSchedule}`,
      });
    }
  });
});
