/**
 * Order Cancel API — DELETE /api/order/cancel
 *
 * Contrato cubierto:
 * - Cancela un pedido que todavía expone la acción "cancelOrder".
 * - Después de cancelar, el detalle y la lista reflejan estatus terminal.
 * - Un segundo intento sobre el mismo pedido regresa error de validación.
 * - La API rechaza payloads sin order_id, con order_id inválido y sin sesión.
 *
 * Nota importante:
 * - Este spec consume un pedido cancelable real de la cuenta QA.
 * - Si en la cuenta no existe ningún pedido con acción de cancelación, el happy
 *   path se salta de forma controlada.
 */
const { test, expect } = require('@playwright/test');

const ORDERS_ENDPOINT = '/api/customer/orders?page_number=1&filter=all';
const CANCEL_REASONS_ENDPOINT = '/api/order/cancel-reasons';
const CANCEL_ENDPOINT = '/api/order/cancel';
const PREFERRED_CANCEL_REASON_NAME = 'Ya no lo necesito';

let sharedContext = null;
let sharedPage = null;
let cancelableOrder = null;
let cancelReasonId = null;
let cancelResponseBody = null;
let canceledOrderDetail = null;
let canceledOrderListEntry = null;

async function loginThroughStorefrontAuth(page, email, password) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

  const csrfResponse = await page.request.get('/api/auth/csrf');
  expect(csrfResponse.status(), 'CSRF endpoint should return 200 before login').toBe(200);

  const { csrfToken } = await csrfResponse.json();
  expect(csrfToken, 'CSRF token should be present before storefront auth').toBeTruthy();

  const loginResponse = await page.request.post('/api/auth/callback/credentials', {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: `${process.env.BASE_URL}/`,
    },
    form: {
      email,
      password,
      method: 'email',
      redirect: 'false',
      csrfToken,
      callbackUrl: `${process.env.BASE_URL}/`,
      json: 'true',
    },
  });

  expect(loginResponse.status(), 'Storefront auth callback should return 200').toBe(200);

  const sessionResponse = await page.request.get('/api/auth/session');
  expect(sessionResponse.status(), 'Authenticated session endpoint should return 200').toBe(200);

  const sessionJson = await sessionResponse.json();
  expect(sessionJson.user?.email, 'Authenticated session should expose the logged-in email').toBeTruthy();
}

async function getJson(requestOrPage, endpoint) {
  const response = await requestOrPage.get(endpoint);
  expect(response.status(), `${endpoint} should return 200`).toBe(200);
  return response.json();
}

async function fetchOrdersList(requestOrPage) {
  return getJson(requestOrPage, ORDERS_ENDPOINT);
}

async function fetchOrderDetail(requestOrPage, orderId) {
  return getJson(requestOrPage, `/api/order/${orderId}`);
}

async function deleteOrder(requestOrPage, payload) {
  return requestOrPage.fetch(CANCEL_ENDPOINT, {
    method: 'DELETE',
    data: payload,
    headers: {
      'Content-Type': 'application/json',
    },
    failOnStatusCode: false,
  });
}

test.describe.serial('Order Cancel API — /api/order/cancel', () => {
  test.beforeAll(async ({ browser }) => {
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      return;
    }

    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await loginThroughStorefrontAuth(sharedPage, email, password);

    const ordersBody = await fetchOrdersList(sharedPage.request);
    cancelableOrder = ordersBody.items.find((item) => item.actions?.cancelOrder) || null;

    const cancelReasonsBody = await getJson(sharedPage.request, CANCEL_REASONS_ENDPOINT);
    const preferredReason =
      cancelReasonsBody.items.find((item) => item.name === PREFERRED_CANCEL_REASON_NAME) ||
      cancelReasonsBody.items[0] ||
      null;

    cancelReasonId = preferredReason?.id ?? null;
  });

  test.afterAll(async () => {
    await sharedContext?.close();
  });

  test.beforeEach(({}, testInfo) => {
    testInfo.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'EF_USER and EF_PASS are required for order cancel API tests'
    );
  });

  test('OC01 - DELETE cancels an active order and returns ok=true', async () => {
    test.skip(!cancelableOrder, 'No cancelable order is available in the first orders page.');
    test.skip(!cancelReasonId, 'No cancel reason is available for the authenticated account.');

    const response = await deleteOrder(sharedPage.request, {
      cancel_reason_id: cancelReasonId,
      order_id: cancelableOrder.id,
    });

    expect(response.status(), 'DELETE /api/order/cancel should return 200 for a cancelable order').toBe(200);

    cancelResponseBody = await response.json();
    expect(cancelResponseBody, 'Successful cancel response should have "ok"').toHaveProperty('ok');
    expect(cancelResponseBody.ok, 'Successful cancel response should return ok=true').toBe(true);
  });

  test('OC02 - after DELETE the order detail and list reflect canceled status', async () => {
    test.skip(!cancelableOrder, 'No cancelable order is available in the first orders page.');

    canceledOrderDetail = await fetchOrderDetail(sharedPage.request, cancelableOrder.id);
    const refreshedOrders = await fetchOrdersList(sharedPage.request);
    canceledOrderListEntry = refreshedOrders.items.find((item) => item.id === cancelableOrder.id) || null;

    expect(canceledOrderDetail.status.type, 'Canceled order detail should expose status.type="canceled"').toBe('canceled');
    expect(
      canceledOrderDetail.status.title,
      'Canceled order detail should expose a status title mentioning cancellation'
    ).toMatch(/cancelado/i);

    expect(
      canceledOrderDetail.actions.cancelOrder,
      'Canceled order detail should no longer expose cancelOrder'
    ).toBeUndefined();
    expect(
      canceledOrderDetail.actions.payOrder,
      'Canceled order detail should no longer expose payOrder'
    ).toBeUndefined();

    expect(canceledOrderListEntry, 'The canceled order should still be present in the orders list').toBeTruthy();
    expect(canceledOrderListEntry.status.type, 'Orders list should reflect status.type="canceled" after deletion').toBe('canceled');
    expect(canceledOrderListEntry.actions.cancelOrder, 'Orders list should no longer expose cancelOrder').toBeUndefined();
    expect(canceledOrderListEntry.actions.payOrder, 'Orders list should no longer expose payOrder').toBeUndefined();
  });

  test('OC03 - a second DELETE on the same order returns 422 already-canceled validation', async () => {
    test.skip(!cancelableOrder, 'No cancelable order is available in the first orders page.');

    const response = await deleteOrder(sharedPage.request, {
      cancel_reason_id: cancelReasonId,
      order_id: cancelableOrder.id,
    });

    expect(response.status(), 'Re-canceling the same order should return 422').toBe(422);

    const bodyText = await response.text();
    expect(
      bodyText,
      'Second cancellation attempt should mention the already-canceled validation'
    ).toContain('already canceled');
  });

  test('OC04 - DELETE without order_id returns 422 validation error', async () => {
    const response = await deleteOrder(sharedPage.request, {
      cancel_reason_id: cancelReasonId,
    });

    expect(response.status(), 'DELETE without order_id should return 422').toBe(422);

    const bodyText = await response.text();
    expect(bodyText, 'Validation error should mention order_id').toContain('order_id');
  });

  test('OC05 - DELETE with a non-existent order_id returns 422 validation error', async () => {
    const response = await deleteOrder(sharedPage.request, {
      cancel_reason_id: cancelReasonId,
      order_id: 999999999,
    });

    expect(response.status(), 'DELETE with an invalid order_id should return 422').toBe(422);

    const bodyText = await response.text();
    expect(
      bodyText,
      'Validation error should mention that the provided order_id is not valid'
    ).toContain('order_id.exists');
  });

  test('OC06 - anonymous DELETE returns a non-200 error because the endpoint requires auth', async ({ request }) => {
    const response = await request.fetch(CANCEL_ENDPOINT, {
      method: 'DELETE',
      data: {
        cancel_reason_id: cancelReasonId ?? 20,
        order_id: cancelableOrder?.id ?? 1,
      },
      headers: {
        'Content-Type': 'application/json',
      },
      failOnStatusCode: false,
    });

    expect(
      response.status(),
      'Anonymous DELETE to order cancel should not return 200'
    ).not.toBe(200);
  });
});
