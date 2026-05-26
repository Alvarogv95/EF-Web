/**
 * Order Cancel Reasons API — GET /api/order/cancel-reasons
 *
 * Contrato esperado:
 * - Devuelve la lista de motivos válidos para cancelar un pedido.
 * - Cada motivo incluye id y name.
 * - La lista alimenta el modal de cancelación desde Mis pedidos.
 *
 * Autenticación:
 * - Requerida. En QA una petición anónima responde con 500.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de razones de cancelacion de pedidos.
// Validaciones clave:
// 1) Lista de razones disponible y estructurada correctamente.
// 2) Campos minimos por razon (id, descripcion, habilitacion) presentes.

const ENDPOINT = '/api/order/cancel-reasons';

let sharedContext = null;
let sharedPage = null;
let cancelReasonsBody = null;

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

async function getCancelReasonsJson(requestOrPage) {
  const response = await requestOrPage.get(ENDPOINT);
  expect(response.status(), `${ENDPOINT} should return 200 for an authenticated customer`).toBe(200);
  return response.json();
}

test.describe.serial('Order Cancel Reasons API — /api/order/cancel-reasons', () => {
  test.beforeAll(async ({ browser }) => {
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      return;
    }

    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await loginThroughStorefrontAuth(sharedPage, email, password);
    cancelReasonsBody = await getCancelReasonsJson(sharedPage.request);
  });

  test.afterAll(async () => {
    await sharedContext?.close();
  });

  test.beforeEach(({}, testInfo) => {
    testInfo.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'EF_USER and EF_PASS are required for order cancel reasons API tests'
    );
  });

  test('@api @orders @cancel CR01 - GET returns 200 with count, items and meta_data', async () => {
    expect(cancelReasonsBody, 'Response should have "count"').toHaveProperty('count');
    expect(cancelReasonsBody, 'Response should have "items"').toHaveProperty('items');
    expect(cancelReasonsBody, 'Response should have "meta_data"').toHaveProperty('meta_data');

    expect(typeof cancelReasonsBody.count, 'count should be a number').toBe('number');
    expect(Array.isArray(cancelReasonsBody.items), 'items should be an array').toBe(true);
  });

  test('@api @orders @cancel CR02 - count matches items length and at least one reason is available', async () => {
    expect(cancelReasonsBody.items.length, 'items.length should match count').toBe(cancelReasonsBody.count);
    expect(cancelReasonsBody.count, 'At least one cancel reason should be available').toBeGreaterThan(0);
  });

  test('@api @orders @cancel CR03 - every cancel reason has a positive numeric id and a non-empty name', async () => {
    for (const item of cancelReasonsBody.items) {
      expect(item, 'Cancel reason should have "id"').toHaveProperty('id');
      expect(item, 'Cancel reason should have "name"').toHaveProperty('name');
      expect(typeof item.id, 'Cancel reason id should be a number').toBe('number');
      expect(item.id, 'Cancel reason id should be > 0').toBeGreaterThan(0);
      expect(typeof item.name, 'Cancel reason name should be a string').toBe('string');
      expect(item.name.length, 'Cancel reason name should not be empty').toBeGreaterThan(0);
    }
  });

  test('@api @orders @cancel CR04 - cancel reason ids are unique', async () => {
    const ids = cancelReasonsBody.items.map((item) => item.id);
    const uniqueIds = new Set(ids);

    expect(uniqueIds.size, 'Cancel reason ids should not be duplicated').toBe(ids.length);
  });

  test('@api @orders @cancel CR05 - known commercial cancel reason "Ya no lo necesito" is available', async () => {
    const reasonNames = cancelReasonsBody.items.map((item) => item.name);

    expect(
      reasonNames,
      'The modal should offer the reason "Ya no lo necesito" used in cancellation flows'
    ).toContain('Ya no lo necesito');
  });

  test('@api @orders @cancel CR06 - meta_data exposes notifications, server and customer flags', async () => {
    expect(cancelReasonsBody.meta_data, 'meta_data should have "notifications"').toHaveProperty('notifications');
    expect(cancelReasonsBody.meta_data, 'meta_data should have "server"').toHaveProperty('server');
    expect(cancelReasonsBody.meta_data, 'meta_data should have "is_new_customer"').toHaveProperty('is_new_customer');
    expect(typeof cancelReasonsBody.meta_data.is_new_customer, 'is_new_customer should be a boolean').toBe('boolean');
  });

  test('@api @orders @cancel CR07 - anonymous GET returns a non-200 error because the endpoint requires auth', async ({ request }) => {
    const response = await request.get(ENDPOINT);

    expect(
      response.status(),
      'Anonymous GET to cancel reasons should not return 200'
    ).not.toBe(200);
  });
});
