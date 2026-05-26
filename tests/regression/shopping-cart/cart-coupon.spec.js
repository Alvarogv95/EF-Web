const { test, expect } = require('@playwright/test');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');

// Objetivo:
// Validar el flujo de cart coupon en regression para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const VALID_COUPON_CODE = (process.env.EF_VALID_COUPON || '').trim();

async function prepareCartWithOneProduct(page, mainCart, secondaryCart) {
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
  await mainCart.clearCartIfPresent().catch(() => {});

  await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
  await addFirstProductToCart(page);
  await secondaryCart.waitForSecondaryCart();
  await secondaryCart.goToCart();

  await mainCart.validateBasicCartInfo();
  await mainCart.validateOrderSummaryInfo();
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

// Objetivo:
// Validar cupones en carrito sin depender de checkout.
// Caso base: cupón inválido debe mostrar error y mantener total sin cambios.
test('@regression @cart @coupon invalid coupon should show error and keep cart total unchanged', async ({ page, browserName }) => {
  test.setTimeout(120000);
  test.skip(browserName === 'firefox', 'Cart coupon regression is currently unstable on firefox due to intermittent PDP/cart setup closures.');

  const mainCart = new MainCart(page);
  const secondaryCart = new SecondaryCart(page);

  await test.step('prepare shopping cart with one product', async () => {
    await prepareCartWithOneProduct(page, mainCart, secondaryCart);
  });

  const totalBeforeCoupon = Number(await mainCart.getCartTotal());
  expect(totalBeforeCoupon, 'Cart total should be greater than zero before applying coupon').toBeGreaterThan(0);

  await test.step('apply invalid coupon code from cart', async () => {
    const codeLabel = await openCouponPanel(page);
    await applyCouponCode(page, codeLabel, 'INVALIDQA123');
  });

  await test.step('validate invalid coupon message and unchanged total', async () => {
    const invalidCouponMessage = page.getByText(
      /Parece que este cup[oó]n no existe|aseg[uú]rate de que est[eé] escrito correctamente/i
    ).first();

    await expect(
      invalidCouponMessage,
      'Invalid coupon feedback message should be visible after applying an invalid code'
    ).toBeVisible({ timeout: 10000 });

    const totalAfterCoupon = Number(await mainCart.getCartTotal());
    expect(
      totalAfterCoupon,
      'Cart total should remain unchanged after applying an invalid coupon'
    ).toBe(totalBeforeCoupon);
  });

  await page.keyboard.press('Escape').catch(() => {});
  await Promise.race([
    mainCart.clearCartIfPresent(1).catch(() => {}),
    page.waitForTimeout(8000),
  ]);
});

// Objetivo:
// Validar cupón válido en carrito:
// 1) Debe aplicar sin mostrar error de cupón inválido.
// 2) Debe dejar evidencia de aplicación (total menor o feedback de cupón aplicado).
test('@regression @cart @coupon valid coupon should apply and update cart summary signals', async ({ page, browserName }) => {
  test.setTimeout(120000);
  test.skip(browserName === 'firefox', 'Cart coupon regression is currently unstable on firefox due to intermittent PDP/cart setup closures.');
  test.skip(
    !VALID_COUPON_CODE,
    'Set EF_VALID_COUPON in env to run the valid coupon regression.'
  );

  const mainCart = new MainCart(page);
  const secondaryCart = new SecondaryCart(page);

  await test.step('prepare shopping cart with one product', async () => {
    await prepareCartWithOneProduct(page, mainCart, secondaryCart);
  });

  const totalBeforeCoupon = Number(await mainCart.getCartTotal());
  expect(totalBeforeCoupon, 'Cart total should be greater than zero before applying valid coupon').toBeGreaterThan(0);

  await test.step('apply valid coupon code from cart', async () => {
    const codeLabel = await openCouponPanel(page);
    await applyCouponCode(page, codeLabel, VALID_COUPON_CODE);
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
    const applyButtonLoader = page
      .getByRole('button', { name: /^Aplicar$/i })
      .first()
      .locator('.v-btn__loader, .v-progress-circular, [role="progressbar"]')
      .first();

    // Espera a que el intento de aplicar cupón "asiente":
    // feedback visible, opción de remover o loader oculto.
    await expect
      .poll(
        async () => {
          const invalidVisible = await invalidCouponMessage.isVisible().catch(() => false);
          const appliedVisible = await appliedCouponMessage.isVisible().catch(() => false);
          const appliedBannerVisible = await appliedCouponBanner.isVisible().catch(() => false);
          const removeVisible = await removeCouponAction.isVisible().catch(() => false);
          const loaderVisible = await applyButtonLoader.isVisible().catch(() => false);
          return invalidVisible || appliedVisible || appliedBannerVisible || removeVisible || !loaderVisible;
        },
        { timeout: 15000, message: 'Coupon apply state did not settle in expected time' }
      )
      .toBeTruthy();
  });

  await test.step('validate valid coupon application signals', async () => {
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

    const totalAfterCoupon = Number(await mainCart.getCartTotal());
    const invalidVisible = await invalidCouponMessage.isVisible().catch(() => false);
    const appliedVisible = await appliedCouponMessage.isVisible().catch(() => false);
    const appliedBannerVisible = await appliedCouponBanner.isVisible().catch(() => false);
    const removeVisible = await removeCouponAction.isVisible().catch(() => false);
    const totalReduced = totalAfterCoupon < totalBeforeCoupon;

    expect(
      invalidVisible,
      'Valid coupon should not show invalid coupon feedback'
    ).toBeFalsy();

    expect(
      totalReduced || appliedVisible || appliedBannerVisible || removeVisible,
      `Valid coupon did not show application evidence. before=${totalBeforeCoupon}, after=${totalAfterCoupon}, code=${VALID_COUPON_CODE}`
    ).toBeTruthy();
  });

  await page.keyboard.press('Escape').catch(() => {});
  await Promise.race([
    mainCart.clearCartIfPresent(1).catch(() => {}),
    page.waitForTimeout(8000),
  ]);
});
