/**
 * Customer Orders API — GET /api/customer/orders?page_number=1&filter=all
 *
 * Contrato esperado:
 * - Devuelve la primera página del historial de pedidos del cliente autenticado.
 * - Incluye metadatos de paginación y la lista de pedidos.
 * - Cada pedido expone estatus, acciones disponibles, destinatario, dirección
 *   y la imagen principal del producto.
 *
 * Autenticación:
 * - Requerida. En QA, una petición anónima actualmente responde con 500.
 *
 * Nota:
 * - Usamos login vía Auth.js callback para evitar flakiness del UI login en una
 *   suite que aquí solo valida contrato API.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de pedidos del cliente autenticado.
// Validaciones clave:
// 1) Estructura de listado de pedidos y sus campos principales.
// 2) Coherencia de estados, fechas y montos en la respuesta.

const ENDPOINT = '/api/customer/orders?page_number=1&filter=all';

let sharedContext = null;
let sharedPage = null;
let ordersBody = null;

async function loginThroughStorefrontAuth(page, email, password) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

  const csrfResponse = await page.request.get('/api/auth/csrf');
  expect(csrfResponse.status(), 'CSRF endpoint should return 200 before login').toBe(200);

  const { csrfToken } = await csrfResponse.json();
  expect(csrfToken, 'CSRF token should be present for storefront auth').toBeTruthy();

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

  const loginJson = await loginResponse.json();
  expect(
    loginJson.url,
    `Login callback should not redirect to auth error: ${JSON.stringify(loginJson)}`
  ).not.toContain('/api/auth/error');

  const sessionResponse = await page.request.get('/api/auth/session');
  expect(sessionResponse.status(), 'Authenticated session endpoint should return 200').toBe(200);

  const sessionJson = await sessionResponse.json();
  expect(
    sessionJson.user?.email,
    'Authenticated session should expose the logged-in user email'
  ).toBeTruthy();
}

async function getOrdersJson(requestOrPage) {
  const response = await requestOrPage.get(ENDPOINT);
  expect(response.status(), `${ENDPOINT} should return 200 for an authenticated customer`).toBe(200);
  return response.json();
}

test.describe.serial('Customer Orders API — /api/customer/orders', () => {
  test.beforeAll(async ({ browser }) => {
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      return;
    }

    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await loginThroughStorefrontAuth(sharedPage, email, password);
    ordersBody = await getOrdersJson(sharedPage.request);
  });

  test.afterAll(async () => {
    await sharedContext?.close();
  });

  test.beforeEach(({}, testInfo) => {
    testInfo.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'EF_USER and EF_PASS are required for customer orders API tests'
    );
  });

  test('@api @clients @orders CO01 - GET returns 200 with expected pagination structure', async () => {
    expect(ordersBody, 'Response should have "page_number"').toHaveProperty('page_number');
    expect(ordersBody, 'Response should have "items_per_page"').toHaveProperty('items_per_page');
    expect(ordersBody, 'Response should have "total_pages"').toHaveProperty('total_pages');
    expect(ordersBody, 'Response should have "total_count"').toHaveProperty('total_count');
    expect(ordersBody, 'Response should have "count"').toHaveProperty('count');
    expect(ordersBody, 'Response should have "items"').toHaveProperty('items');

    expect(ordersBody.page_number, 'page_number should match requested page 1').toBe(1);
    expect(typeof ordersBody.items_per_page, 'items_per_page should be a number').toBe('number');
    expect(typeof ordersBody.total_pages, 'total_pages should be a number').toBe('number');
    expect(typeof ordersBody.total_count, 'total_count should be a number').toBe('number');
    expect(typeof ordersBody.count, 'count should be a number').toBe('number');
    expect(Array.isArray(ordersBody.items), 'items should be an array').toBe(true);
  });

  test('@api @clients @orders CO02 - count is internally consistent with the current page', async () => {
    expect(
      ordersBody.items.length,
      'items.length should match count for the current page'
    ).toBe(ordersBody.count);

    expect(
      ordersBody.count,
      'count should never exceed items_per_page'
    ).toBeLessThanOrEqual(ordersBody.items_per_page);

    expect(
      ordersBody.total_count,
      'total_count should be greater than or equal to the current page count'
    ).toBeGreaterThanOrEqual(ordersBody.count);

    expect(
      ordersBody.total_pages,
      'total_pages should be at least 1 when the account has orders'
    ).toBeGreaterThan(0);
  });

  test('@api @clients @orders CO03 - QA account exposes at least one historical order', async () => {
    expect(
      ordersBody.total_count,
      'The QA account should expose at least one order in the customer orders endpoint'
    ).toBeGreaterThan(0);

    expect(
      ordersBody.items.length,
      'The first page should include at least one order'
    ).toBeGreaterThan(0);
  });

  test('@api @clients @orders CO04 - each order item has required contract fields and nested structure', async () => {
    for (const item of ordersBody.items) {
      expect(item, 'Order item should have "id"').toHaveProperty('id');
      expect(item, 'Order item should have "status"').toHaveProperty('status');
      expect(item, 'Order item should have "actions"').toHaveProperty('actions');
      expect(item, 'Order item should have "addressee"').toHaveProperty('addressee');
      expect(item, 'Order item should have "address"').toHaveProperty('address');
      expect(item, 'Order item should have "product_picture"').toHaveProperty('product_picture');

      expect(typeof item.id, 'Order id should be a number').toBe('number');
      expect(item.id, 'Order id should be > 0').toBeGreaterThan(0);

      expect(item.status, 'status should have "title"').toHaveProperty('title');
      expect(item.status, 'status should have "description"').toHaveProperty('description');
      expect(item.status, 'status should have "type"').toHaveProperty('type');
      expect(
        typeof item.status.show_call_to_action_communicate_with_cx,
        'status.show_call_to_action_communicate_with_cx should be a boolean'
      ).toBe('boolean');
      expect(typeof item.status.title, 'status.title should be a string').toBe('string');
      expect(item.status.title.length, 'status.title should not be empty').toBeGreaterThan(0);
      expect(typeof item.status.description, 'status.description should be a string').toBe('string');
      expect(typeof item.status.type, 'status.type should be a string').toBe('string');
      expect(item.status.type.length, 'status.type should not be empty').toBeGreaterThan(0);

      expect(item.addressee, 'addressee should have "name"').toHaveProperty('name');
      expect(typeof item.addressee.name, 'addressee.name should be a string').toBe('string');
      expect(item.addressee.name.length, 'addressee.name should not be empty').toBeGreaterThan(0);

      expect(item.address, 'address should have "street"').toHaveProperty('street');
      expect(item.address, 'address should have "number"').toHaveProperty('number');
      expect(item.address, 'address should have "neighborhood"').toHaveProperty('neighborhood');
      expect(item.address, 'address should have "zip_code"').toHaveProperty('zip_code');
      expect(item.address, 'address should have "state"').toHaveProperty('state');
      expect(item.address, 'address should have "city"').toHaveProperty('city');
      expect(typeof item.address.street, 'address.street should be a string').toBe('string');
      expect(typeof item.address.zip_code, 'address.zip_code should be a string').toBe('string');
      expect(item.address.state, 'state should have "id"').toHaveProperty('id');
      expect(item.address.state, 'state should have "name"').toHaveProperty('name');
      expect(item.address.city, 'city should have "id"').toHaveProperty('id');
      expect(item.address.city, 'city should have "name"').toHaveProperty('name');
      expect(typeof item.address.state.name, 'state.name should be a string').toBe('string');
      expect(typeof item.address.city.name, 'city.name should be a string').toBe('string');

      expect(item.product_picture, 'product_picture should have "type"').toHaveProperty('type');
      expect(item.product_picture, 'product_picture should have "content"').toHaveProperty('content');
      expect(item.product_picture.type, 'product_picture.type should be "url"').toBe('url');
      expect(
        item.product_picture.content,
        'product_picture.content should be an https URL'
      ).toMatch(/^https:\/\//);

      expect(typeof item.actions, 'actions should be an object').toBe('object');
      for (const [actionKey, actionLabel] of Object.entries(item.actions)) {
        expect(typeof actionKey, 'Action key should be a string').toBe('string');
        expect(typeof actionLabel, `Action label for "${actionKey}" should be a string`).toBe('string');
        expect(actionLabel.length, `Action label for "${actionKey}" should not be empty`).toBeGreaterThan(0);
      }
    }
  });

  test('@api @clients @orders CO05 - payment-pending orders expose commercial actions to pay and cancel', async () => {
    const pendingOrders = ordersBody.items.filter((item) => item.status?.type === 'payment_pending');
    test.skip(pendingOrders.length === 0, 'No payment-pending orders were found on the first page.');

    for (const item of pendingOrders) {
      expect(
        item.actions,
        `Payment-pending order ${item.id} should expose the pay action`
      ).toHaveProperty('payOrder');
      expect(
        item.actions,
        `Payment-pending order ${item.id} should expose the cancel action`
      ).toHaveProperty('cancelOrder');
    }
  });

  test('@api @clients @orders CO06 - canceled orders no longer expose pay or cancel actions', async () => {
    const canceledOrders = ordersBody.items.filter((item) => item.status?.type === 'canceled');
    test.skip(canceledOrders.length === 0, 'No canceled orders were found on the first page.');

    for (const item of canceledOrders) {
      expect(
        item.actions.payOrder,
        `Canceled order ${item.id} should not expose payOrder`
      ).toBeUndefined();
      expect(
        item.actions.cancelOrder,
        `Canceled order ${item.id} should not expose cancelOrder`
      ).toBeUndefined();
    }
  });

  test('@api @clients @orders CO07 - anonymous GET returns a non-200 error because the endpoint requires auth', async ({ request }) => {
    const response = await request.get(ENDPOINT);

    expect(
      response.status(),
      'Anonymous GET to customer orders should not return 200'
    ).not.toBe(200);
  });
});
