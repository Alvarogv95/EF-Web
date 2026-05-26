/**
 * Shopping Cart Coupon API
 *
 * Endpoints reales observados en QA storefront:
 * - POST   /api/customer/coupons   -> aplicar cupón al carrito
 * - DELETE /api/customer/coupons   -> remover cupón / no-op idempotente
 *
 * Hallazgos del ambiente QA:
 * - La operación funciona sobre sesión anónima siempre que exista contexto
 *   store/city y un carrito con producto.
 * - El cupón configurado en EF_VALID_COUPON puede expirar; cuando eso pasa,
 *   el happy path se deja en skip controlado en lugar de volver roja la suite
 *   por un dato vencido del ambiente.
 * - Pendiente conocido del batch 4: hasta contar con un cupón vigente, los
 *   casos de apply/remove happy path deben permanecer en skip con nota
 *   explícita de data issue en QA.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato API de cupones aplicados al carrito.
// Validaciones clave:
// 1) Manejo correcto de cupon valido/invalido.
// 2) Impacto esperado en montos y resumen del carrito.
const {
  getJsonWithRetry,
  requestWithRetry,
} = require('../../helpers/api-resilience.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

const APPLY_ENDPOINT = '/api/customer/coupons';
const DELETE_ENDPOINT = '/api/customer/coupons';
const CART_ENDPOINT = '/api/shopping-cart';
const CITY_ROUTE = '/florerias-nuevo-leon/monterrey';
const KNOWN_PRODUCT_ID = 3;
const VALID_COUPON_CODE = String(process.env.EF_VALID_COUPON || '').trim();

let sharedContext = null;
let sharedPage = null;
let storeId = 1;
let cityId = 15696;
let configuredCouponApply = null;
let suiteLock = null;

function extractCouponExpirationDate(responseText) {
  const match = String(responseText || '').match(/"valid_until":"([^"]+)"/);
  return match ? match[1] : '';
}

function addProductPayload() {
  return {
    product: [{
      id: KNOWN_PRODUCT_ID,
      quantity: 1,
      sold_by: 'main',
      parent_product_id: null,
      megamenu_category_id: 0,
      megamenu_category_list_id: 0,
      megamenu_subcategory_id: 0,
      product_position: 1,
      category_id: 1,
      category_name: 'Más vendidos',
    }],
    shipping: { date: null, schedule: '', valid_until: '' },
    storeId,
    cityId,
    fbp: '',
  };
}

async function getCartJson(requestOrPage) {
  const { response, body } = await getJsonWithRetry(requestOrPage, CART_ENDPOINT, {
    attempts: 4,
    retryDelayMs: 1000,
  });
  expect(response.status(), `${CART_ENDPOINT} should return 200`).toBe(200);
  return body;
}

async function clearKnownProductFromCart(page) {
  await page.request.delete(`/api/shopping-cart/product/${KNOWN_PRODUCT_ID}`, {
    data: {
      location: { storeId, cityId },
    },
    failOnStatusCode: false,
  }).catch(() => {});
}

async function ensureSeededCart(page) {
  await clearKnownProductFromCart(page);

  const response = await requestWithRetry(page.request, 'post', '/api/shopping-cart/product', {
    attempts: 4,
    retryDelayMs: 1000,
    data: addProductPayload(),
  });
  expect(response.status(), 'Adding the known product to cart should return 204').toBe(204);

  const cart = await getCartJson(page.request);
  expect(cart.products.count, 'Seeded cart should contain at least one product').toBeGreaterThan(0);
  return cart;
}

async function resolveStoreAndCityIds(context, page) {
  await page.goto(CITY_ROUTE, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

  const cookies = await context.cookies();
  const efldl = cookies.find((cookie) => cookie.name === 'efldl');
  if (!efldl) {
    return;
  }

  try {
    const parsed = JSON.parse(decodeURIComponent(efldl.value));
    storeId = parsed.store?.id ?? storeId;
    cityId = parsed.city?.id ?? cityId;
  } catch (_) {}
}

async function applyCoupon(page, couponCode) {
  return requestWithRetry(page.request, 'post', APPLY_ENDPOINT, {
    attempts: 3,
    retryDelayMs: 1000,
    data: {
      coupon_code: couponCode,
      storeID: storeId,
      cityID: cityId,
    },
    failOnStatusCode: false,
  });
}

async function deleteCoupon(page) {
  return requestWithRetry(page.request, 'fetch', DELETE_ENDPOINT, {
    attempts: 3,
    retryDelayMs: 1000,
    method: 'DELETE',
    data: {
      storeID: storeId,
      cityID: cityId,
    },
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

test.describe.serial('Shopping Cart Coupon API — /api/customer/coupons', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(90000);
    suiteLock = await acquireSuiteLock('cart-authenticated-api');
    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await resolveStoreAndCityIds(sharedContext, sharedPage);
    await ensureSeededCart(sharedPage);
  });

  test.afterAll(async () => {
    await sharedContext?.close();
    await releaseSuiteLock(suiteLock);
  });

  test('@api @cart @coupon CC01 - POST invalid coupon returns 422 with coupon_code.exists validation', async () => {
    await ensureSeededCart(sharedPage);

    const response = await applyCoupon(sharedPage, 'INVALIDQA123');
    expect(response.status(), 'Invalid coupon apply should return 422').toBe(422);

    const bodyText = await response.text();
    expect(bodyText, 'Invalid coupon error should mention coupon_code.exists').toContain('coupon_code.exists');

    const cart = await getCartJson(sharedPage.request);
    expect(cart.discount, 'Cart discount should remain 0 after invalid coupon attempt').toBe(0);
    expect(cart.coupon_applied, 'Cart should not expose applied coupons after invalid attempt').toEqual([]);
  });

  test('@api @cart @coupon CC02 - DELETE without applied coupon is a no-op and keeps the cart unchanged', async () => {
    const cartBeforeDelete = await ensureSeededCart(sharedPage);

    const response = await deleteCoupon(sharedPage);
    expect(response.status(), 'Delete coupon without an applied coupon should return 200').toBe(200);

    const body = await response.json();
    expect(body.ok, 'Delete coupon without an applied coupon should still return ok=true').toBe(true);

    const cartAfterDelete = await getCartJson(sharedPage.request);
    expect(cartAfterDelete.discount, 'Cart discount should remain 0 after no-op delete').toBe(0);
    expect(cartAfterDelete.coupon_applied, 'Cart should still expose no applied coupons after no-op delete').toEqual([]);
    expect(cartAfterDelete.total, 'No-op delete should not change the cart total').toBe(cartBeforeDelete.total);
  });

  test('@api @cart @coupon CC03 - configured coupon applies successfully when it is still active', async () => {
    test.skip(
      !VALID_COUPON_CODE,
      'Pending data setup: define a vigente EF_VALID_COUPON to enable the coupon happy-path API contract.'
    );

    await ensureSeededCart(sharedPage);

    const response = await applyCoupon(sharedPage, VALID_COUPON_CODE);
    const responseText = await response.text();

    if (response.status() === 422 && responseText.includes('coupon_code_expired')) {
      const expirationDate = extractCouponExpirationDate(responseText);
      configuredCouponApply = {
        status: response.status(),
        bodyText: responseText,
        skippedBecauseExpired: true,
        expirationDate,
      };
      test.skip(
        true,
        `Pending QA data: EF_VALID_COUPON is expired${expirationDate ? ` (valid_until=${expirationDate})` : ''}. Keep batch 4 happy path skipped until a vigente coupon is shared.`
      );
    }

    expect(response.status(), `Configured coupon should apply successfully. Response: ${responseText}`).toBe(200);

    configuredCouponApply = {
      status: response.status(),
      bodyText: responseText,
      skippedBecauseExpired: false,
    };

    const cart = await getCartJson(sharedPage.request);
    expect(Array.isArray(cart.coupon_applied), 'Cart should expose coupon_applied as an array').toBe(true);
    expect(cart.coupon_applied.length, 'Cart should expose at least one applied coupon after success').toBeGreaterThan(0);
    expect(cart.discount, 'Cart discount should be greater than 0 after applying a valid coupon').toBeGreaterThan(0);
  });

  test('@api @cart @coupon CC04 - DELETE removes the coupon from cart when a configured coupon applied successfully', async () => {
    test.skip(
      !VALID_COUPON_CODE,
      'Pending data setup: define a vigente EF_VALID_COUPON to enable the coupon remove API contract.'
    );
    test.skip(
      !configuredCouponApply || configuredCouponApply.skippedBecauseExpired,
      `Pending QA data: configured coupon did not apply successfully${configuredCouponApply?.expirationDate ? ` (valid_until=${configuredCouponApply.expirationDate})` : ''}, so remove-after-apply stays skipped in this run.`
    );

    const cartBeforeDelete = await getCartJson(sharedPage.request);
    expect(cartBeforeDelete.coupon_applied.length, 'A coupon should be present before delete-after-apply').toBeGreaterThan(0);
    expect(cartBeforeDelete.discount, 'A discount should be present before delete-after-apply').toBeGreaterThan(0);

    const response = await deleteCoupon(sharedPage);
    expect(response.status(), 'Delete coupon after apply should return 200').toBe(200);

    const body = await response.json();
    expect(body.ok, 'Delete coupon after apply should return ok=true').toBe(true);

    const cartAfterDelete = await getCartJson(sharedPage.request);
    expect(cartAfterDelete.discount, 'Discount should be cleared after deleting the coupon').toBe(0);
    expect(cartAfterDelete.coupon_applied, 'coupon_applied should be empty after deleting the coupon').toEqual([]);
    expect(cartAfterDelete.total, 'Cart total should return to the non-discounted amount after deleting the coupon').toBeGreaterThanOrEqual(cartBeforeDelete.total);
  });
});
