const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart, addSecondProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');

const VALID_COUPON_CODE = (process.env.EF_VALID_COUPON || '').trim();

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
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

function isSummaryLikeLabel(line) {
  return /^(subtotal|descuento|envio|envío|total|monto a pagar)$/i.test(normalizeText(line));
}

function extractAmountNearLabel(lines, labelRegex, { maxLookahead = 8, allowGratisZero = false } = {}) {
  const labelIndex = lines.findIndex((line) => labelRegex.test(line));
  if (labelIndex < 0) {
    return '';
  }

  let currencyMarkerSeen = false;
  for (let index = labelIndex + 1; index < Math.min(lines.length, labelIndex + maxLookahead + 1); index++) {
    const candidate = String(lines[index] || '').trim();
    if (!candidate) {
      continue;
    }

    if (isSummaryLikeLabel(candidate)) {
      break;
    }

    if (allowGratisZero && /gratis|free/i.test(candidate)) {
      return '0';
    }

    if (candidate.includes('$')) {
      currencyMarkerSeen = true;
      const inlineCurrencyAmount = extractCurrencyAmountInteger(candidate);
      if (inlineCurrencyAmount) {
        return inlineCurrencyAmount;
      }
      continue;
    }

    if (currencyMarkerSeen) {
      const amountAfterCurrency = extractAmountInteger(candidate);
      if (amountAfterCurrency) {
        return amountAfterCurrency;
      }
    }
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
    return '';
  }

  const normalizedDigits = spacedDigitsMatch[0].replace(/\D/g, '');
  return normalizedDigits.length >= 6 ? normalizedDigits : '';
}

function toIntAmount(value) {
  if (value === '' || value === null || value === undefined) {
    return NaN;
  }
  const number = Number(String(value).replace(/[^\d]/g, ''));
  return Number.isFinite(number) ? number : NaN;
}

function extractTotalsContract(lines) {
  const subtotal = extractAmountNearLabel(lines, /^subtotal$/i);
  const discount = extractAmountNearLabel(lines, /^descuento$/i);
  const shipping = extractAmountNearLabel(lines, /^env[ií]o$/i, { allowGratisZero: true });
  const total = extractAmountNearLabel(lines, /^total$/i) || extractAmountNearLabel(lines, /monto a pagar/i);

  return { subtotal, discount, shipping, total };
}

function assertTotalsMath(totals, label) {
  const subtotalInt = toIntAmount(totals.subtotal);
  const discountInt = toIntAmount(totals.discount);
  const shippingInt = toIntAmount(totals.shipping);
  const totalInt = toIntAmount(totals.total);

  expect(Number.isFinite(subtotalInt), `${label}: subtotal must be numeric`).toBeTruthy();
  expect(Number.isFinite(discountInt), `${label}: discount must be numeric`).toBeTruthy();
  expect(Number.isFinite(shippingInt), `${label}: shipping must be numeric`).toBeTruthy();
  expect(Number.isFinite(totalInt), `${label}: total must be numeric`).toBeTruthy();
  expect(
    subtotalInt + shippingInt - discountInt,
    `${label}: total should equal subtotal + shipping - discount`
  ).toBe(totalInt);
}

async function getVisibleLines(page) {
  const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
  return bodyText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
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
  const paymentSignals = await Promise.all([
    checkout.oxxoPaymentButton.isVisible().catch(() => false),
    checkout.oxxoPaymentRadio.isVisible().catch(() => false),
    checkout.completePurchaseButton.isVisible().catch(() => false),
  ]);
  return paymentSignals.some(Boolean);
}

function generatePhoneWithMonterreyLada() {
  const ladaPrefix = '81';
  const remainingDigits = Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0');
  return `${ladaPrefix}${remainingDigits}`;
}

async function openCouponPanel(page) {
  const couponCardByTestId = page.getByTestId('shopping-cart-coupon').first();
  const couponCardByText = page.getByText(/^Cup[oó]n de descuento$/i).first();

  const trigger = (await couponCardByTestId.isVisible().catch(() => false))
    ? couponCardByTestId
    : couponCardByText;

  await expect(trigger, 'Coupon trigger should be visible in shopping cart summary').toBeVisible({ timeout: 10000 });
  await trigger.scrollIntoViewIfNeeded().catch(() => {});
  await trigger.click({ timeout: 5000 }).catch(async () => {
    await trigger.click({ force: true, timeout: 5000 });
  });

  const codeLabel = page.getByText(/Ingresa un c[oó]digo/i).first();
  await expect(codeLabel, 'Coupon code input label should be visible after opening coupon section').toBeVisible({ timeout: 10000 });
  return codeLabel;
}

async function applyCouponCode(page, codeLabel, code) {
  const codeInput = codeLabel.locator('xpath=following::input[not(@inputmode="numeric")][1]').first();
  await expect(codeInput, 'Coupon code input should be visible').toBeVisible({ timeout: 10000 });

  await codeInput.click({ timeout: 3000 }).catch(() => {});
  await codeInput.fill('', { timeout: 3000 }).catch(() => {});
  await codeInput.fill(code, { timeout: 5000 });

  const nearApplyButton = codeLabel.locator('xpath=following::button[1]').first();
  if (await nearApplyButton.isVisible().catch(() => false)) {
    await nearApplyButton.click({ timeout: 5000 }).catch(async () => {
      await nearApplyButton.click({ force: true, timeout: 5000 });
    });
    return;
  }

  const globalApplyButton = page.getByRole('button', { name: /^Aplicar$/i }).first();
  await expect(globalApplyButton, 'Apply button should be visible for coupon submission').toBeVisible({ timeout: 5000 });
  await globalApplyButton.click({ timeout: 5000 }).catch(async () => {
    await globalApplyButton.click({ force: true, timeout: 5000 });
  });
}

async function applyValidCouponAndCollectSignals(page, mainCart, code) {
  const totalBeforeCoupon = await mainCart.getCartTotal();
  const codeLabel = await openCouponPanel(page);
  await applyCouponCode(page, codeLabel, code);
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});

  const invalidCouponMessage = page.getByText(
    /Parece que este cup[oó]n no existe|aseg[uú]rate de que est[eé] escrito correctamente/i
  ).first();
  const appliedCouponMessage = page.getByText(
    /cup[oó]n aplicado|c[oó]digo aplicado|descuento aplicado|promoci[oó]n aplicada|se aplic[oó]/i
  ).first();
  const appliedCouponBanner = page.getByText(
    /est[aá]s recibiendo|% ?off|you are getting|discount/i
  ).first();
  const removeCouponAction = page.getByText(/^Remover$/i).first();

  await expect
    .poll(
      async () => {
        const invalidVisible = await invalidCouponMessage.isVisible().catch(() => false);
        const appliedVisible = await appliedCouponMessage.isVisible().catch(() => false);
        const appliedBannerVisible = await appliedCouponBanner.isVisible().catch(() => false);
        const removeVisible = await removeCouponAction.isVisible().catch(() => false);
        return invalidVisible || appliedVisible || appliedBannerVisible || removeVisible;
      },
      { timeout: 15000, message: 'Coupon apply state did not settle in expected time' }
    )
    .toBeTruthy();

  const invalidVisible = await invalidCouponMessage.isVisible().catch(() => false);
  const appliedVisible = await appliedCouponMessage.isVisible().catch(() => false);
  const appliedBannerVisible = await appliedCouponBanner.isVisible().catch(() => false);
  const removeVisible = await removeCouponAction.isVisible().catch(() => false);
  const totalAfterCoupon = await mainCart.getCartTotal();
  const totalReduced = toIntAmount(totalAfterCoupon) < toIntAmount(totalBeforeCoupon);
  const evidence = totalReduced || appliedVisible || appliedBannerVisible || removeVisible;

  return {
    totalBeforeCoupon,
    totalAfterCoupon,
    invalidVisible,
    evidence,
    totalReduced,
  };
}

async function reachOxxoPaymentAndExtractTotals(page, mainCart, checkout) {
  let entrySignals = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await mainCart.validateButtonProceedToCheckout().catch(() => {});

    entrySignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    if (entrySignals.navigatedToCheckout) {
      break;
    }

    await page.waitForTimeout(1500);
  }

  if (!entrySignals) {
    entrySignals = {
      navigatedToCheckout: false,
      hasSuccessfulRelevantResponse: false,
      currentUrl: page.url(),
    };
  }

  let checkoutOpened = entrySignals.navigatedToCheckout;

  if (!checkoutOpened && entrySignals.hasSuccessfulRelevantResponse) {
    await page.goto('/checkout', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const checkoutTitle = page.getByText(/Proceso de compra|Checkout/i).first();
    const checkoutPhoneStep = page.getByText(/Confirma tu tel[eé]fono|Your phone number/i).first();
    const checkoutOrderSummary = page.getByText(/Resumen del pedido|Order Summary/i).first();

    const checkoutTitleVisible = await checkoutTitle.isVisible().catch(() => false);
    const checkoutPhoneStepVisible = await checkoutPhoneStep.isVisible().catch(() => false);
    const checkoutOrderSummaryVisible = await checkoutOrderSummary.isVisible().catch(() => false);
    const checkoutUiDetected = checkoutTitleVisible && (checkoutPhoneStepVisible || checkoutOrderSummaryVisible);

    checkoutOpened = /\/checkout/.test(page.url()) || checkoutUiDetected;
  }

  if (!checkoutOpened) {
    return {
      blocked: true,
      entrySignals,
      currentUrl: page.url(),
      totals: null,
    };
  }

  await advanceCheckoutToPayment(page, checkout);
  await checkout.selectOxxoPayment();

  await expect(checkout.completePurchaseButton).toBeVisible({ timeout: 10000 });
  await expect(checkout.completePurchaseButton).toBeEnabled({ timeout: 10000 });

  const linesBeforePurchase = await getVisibleLines(page);
  return {
    blocked: false,
    entrySignals,
    currentUrl: page.url(),
    totals: extractTotalsContract(linesBeforePurchase),
  };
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
      { timeout: 15000, message: 'Checkout should expose shipping or payment signals' }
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
        { timeout: 7000, message: 'Checkout should open dedication step after schedule selection' }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    if (dedicationStepOpened) {
      break;
    }

    await page.waitForTimeout(1200);
  }

  expect(dedicationStepOpened, 'Dedication step should be reachable during checkout progression').toBeTruthy();

  await expect(checkout.messageTextarea).toBeVisible({ timeout: 10000 });
  await expect(checkout.signatureInput).toBeVisible({ timeout: 10000 });
  await checkout.messageTextarea.fill('Prueba cupón + OXXO contrato de totales');
  await checkout.signatureInput.fill('QA Cupon OXXO');
  await clickVisibleNextButton(page);

  await expect
    .poll(async () => isPaymentStepActive(checkout), {
      timeout: 15000,
      message: 'Checkout should reach real payment step (payment methods/complete purchase visible)',
    })
    .toBeTruthy();
}

// Objetivo:
// Validar el contrato comercial de totales en flujo Cupón + OXXO:
// 1) Aplicar cupón válido en carrito.
// 2) Llegar a pago OXXO y validar subtotal, descuento, envío y total final antes de comprar.
// 3) Completar compra y validar consistencia de total final (y desglose cuando esté visible).
test('@regression coupon + oxxo totals contract should remain consistent before and after purchase', async ({ page }) => {
  test.setTimeout(420000);

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run coupon + OXXO totals contract.');
  test.skip(!VALID_COUPON_CODE, 'Set EF_VALID_COUPON to run coupon + OXXO totals contract.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);

  await test.step('login, prepare catalog and add one product to cart', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toBeVisible({ timeout: 15000 });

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
    await mainCart.validateButtonProceedToCheckout();
  });

  let totalAfterCouponInCart = '';
  await test.step('apply valid coupon in cart and validate application signals', async () => {
    const couponSignals = await applyValidCouponAndCollectSignals(page, mainCart, VALID_COUPON_CODE);
    totalAfterCouponInCart = couponSignals.totalAfterCoupon;

    expect(
      toIntAmount(couponSignals.totalBeforeCoupon),
      'Cart total should be numeric before applying coupon'
    ).toBeGreaterThan(0);
    expect(couponSignals.invalidVisible, 'Valid coupon should not show invalid coupon feedback').toBeFalsy();
    expect(
      couponSignals.evidence,
      `Valid coupon did not show application evidence. before=${couponSignals.totalBeforeCoupon}, after=${couponSignals.totalAfterCoupon}, code=${VALID_COUPON_CODE}`
    ).toBeTruthy();
  });

  let totalsBeforePurchase = null;
  await test.step('enter checkout, advance to OXXO payment and validate pre-purchase totals contract', async () => {
    let checkoutState = await reachOxxoPaymentAndExtractTotals(page, mainCart, checkout);
    if (checkoutState.blocked) {
      test.skip(
        true,
        `Blocker: with coupon applied, checkout redirects and cannot be opened. Signals: ${JSON.stringify(checkoutState.entrySignals)}`
      );
    }
    totalsBeforePurchase = checkoutState.totals;

    // Recuperación de datos: algunos cupones sólo aplican a ciertos productos.
    // Si el primer SKU no expone descuento en checkout, reintentamos con el segundo.
    if (!totalsBeforePurchase.discount) {
      test.info().annotations.push({
        type: 'coupon-without-discount-first-product',
        description: `No discount row visible in checkout for first product. Retrying with second product. totals=${JSON.stringify(totalsBeforePurchase)}`,
      });

      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await mainCart.clearCartIfPresent().catch(() => {});

      await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await home.dismissAppBannerIfPresent();
      await home.dismissNotificationsIfPresent();
      await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 });

      await addSecondProductToCart(page);
      await secondaryCart.waitForSecondaryCart();
      await secondaryCart.validateGoToCartButton();
      await secondaryCart.goToCart();

      await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });
      await mainCart.validateBasicCartInfo();
      await mainCart.validateButtonProceedToCheckout();

      const retryCouponSignals = await applyValidCouponAndCollectSignals(page, mainCart, VALID_COUPON_CODE);
      totalAfterCouponInCart = retryCouponSignals.totalAfterCoupon;
      expect(retryCouponSignals.invalidVisible, 'Valid coupon should not show invalid coupon feedback on retry').toBeFalsy();
      expect(
        retryCouponSignals.evidence,
        `Valid coupon did not show application evidence on retry. before=${retryCouponSignals.totalBeforeCoupon}, after=${retryCouponSignals.totalAfterCoupon}, code=${VALID_COUPON_CODE}`
      ).toBeTruthy();

      checkoutState = await reachOxxoPaymentAndExtractTotals(page, mainCart, checkout);
      if (checkoutState.blocked) {
        test.skip(
          true,
          `Blocker: checkout still cannot open after coupon retry with second product. Signals: ${JSON.stringify(checkoutState.entrySignals)}`
        );
      }
      totalsBeforePurchase = checkoutState.totals;
    }

    expect(totalsBeforePurchase.subtotal, 'Pre-purchase subtotal should be visible in checkout').toBeTruthy();
    expect(totalsBeforePurchase.discount, 'Pre-purchase discount should be visible in checkout when coupon is applied').toBeTruthy();
    expect(totalsBeforePurchase.shipping, 'Pre-purchase shipping should be visible in checkout').toBeTruthy();
    expect(totalsBeforePurchase.total, 'Pre-purchase total should be visible in checkout').toBeTruthy();

    expect(
      toIntAmount(totalsBeforePurchase.discount),
      `Pre-purchase discount should be greater than zero. Extracted: ${JSON.stringify(totalsBeforePurchase)}`
    ).toBeGreaterThan(0);
    assertTotalsMath(totalsBeforePurchase, 'Before purchase totals contract');

    const cartTotalInt = toIntAmount(totalAfterCouponInCart);
    const checkoutTotalInt = toIntAmount(totalsBeforePurchase.total);
    if (Number.isFinite(cartTotalInt) && Number.isFinite(checkoutTotalInt)) {
      expect(
        checkoutTotalInt >= cartTotalInt,
        `Checkout total should be >= cart total with coupon once shipping is resolved. cart=${cartTotalInt}, checkout=${checkoutTotalInt}`
      ).toBeTruthy();
    }
  });

  await test.step('complete purchase and validate post-purchase totals contract consistency', async () => {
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
    const totalsAfterPurchase = extractTotalsContract(linesAfterPurchase);
    const referenceValue = extractReferenceValueFromLines(linesAfterPurchase);

    expect(referenceValue, 'Post-purchase OXXO confirmation should show a payment reference value').toBeTruthy();
    expect(
      toIntAmount(totalsAfterPurchase.total),
      'Post-purchase total (or monto a pagar) should be visible and numeric'
    ).toBeGreaterThan(0);

    expect(
      totalsAfterPurchase.total,
      `Post-purchase total should match pre-purchase total. before=${totalsBeforePurchase.total}, after=${totalsAfterPurchase.total}`
    ).toBe(totalsBeforePurchase.total);

    const hasBreakdownAfterPurchase =
      Boolean(totalsAfterPurchase.subtotal) &&
      Boolean(totalsAfterPurchase.discount) &&
      Boolean(totalsAfterPurchase.shipping);

    if (hasBreakdownAfterPurchase) {
      expect(
        totalsAfterPurchase.subtotal,
        `Post-purchase subtotal should match pre-purchase subtotal. before=${totalsBeforePurchase.subtotal}, after=${totalsAfterPurchase.subtotal}`
      ).toBe(totalsBeforePurchase.subtotal);
      expect(
        totalsAfterPurchase.discount,
        `Post-purchase discount should match pre-purchase discount. before=${totalsBeforePurchase.discount}, after=${totalsAfterPurchase.discount}`
      ).toBe(totalsBeforePurchase.discount);
      expect(
        totalsAfterPurchase.shipping,
        `Post-purchase shipping should match pre-purchase shipping. before=${totalsBeforePurchase.shipping}, after=${totalsAfterPurchase.shipping}`
      ).toBe(totalsBeforePurchase.shipping);
      assertTotalsMath(totalsAfterPurchase, 'After purchase totals contract');
    } else {
      test.info().annotations.push({
        type: 'post-purchase-breakdown-not-visible',
        description: `Post-purchase breakdown is not fully visible. before=${JSON.stringify(totalsBeforePurchase)}, after=${JSON.stringify(totalsAfterPurchase)}`,
      });
    }
  });
});
