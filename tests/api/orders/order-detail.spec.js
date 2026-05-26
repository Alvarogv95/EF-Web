/**
 * Order Detail API — GET /api/order/:id
 *
 * Contrato esperado:
 * - Devuelve el detalle completo de un pedido existente del cliente autenticado.
 * - Incluye resumen económico, estatus, dedicatoria, destinatario, dirección,
 *   productos y bloque de pago.
 *
 * Estrategia:
 * - Primero resolvemos un orderId real desde /api/customer/orders.
 * - Preferimos un pedido en "payment_pending" para maximizar señal comercial;
 *   si no existe, usamos el primer pedido disponible.
 *
 * Autenticación:
 * - Requerida. En QA una petición anónima responde con 500.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del detalle de pedido.
// Validaciones clave:
// 1) Presencia de datos comerciales clave (productos, montos, estatus).
// 2) Integridad de campos de entrega/pago/referencia en el detalle.
const {
  getJsonWithRetry,
  requestWithRetry,
  waitForAuthenticatedSession,
} = require('../../helpers/api-resilience.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

const ORDERS_ENDPOINT = '/api/customer/orders?page_number=1&filter=all';

let sharedContext = null;
let sharedPage = null;
let referenceOrder = null;
let orderDetail = null;
let suiteLock = null;

async function loginThroughStorefrontAuth(page, email, password) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

  const csrfResponse = await requestWithRetry(page.request, 'get', '/api/auth/csrf', {
    attempts: 2,
    retryDelayMs: 500,
  });
  expect(csrfResponse.status(), 'CSRF endpoint should return 200 before login').toBe(200);

  const { csrfToken } = await csrfResponse.json();
  expect(csrfToken, 'CSRF token should be present before storefront auth').toBeTruthy();

  const loginResponse = await requestWithRetry(page.request, 'post', '/api/auth/callback/credentials', {
    attempts: 2,
    retryDelayMs: 500,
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
  await waitForAuthenticatedSession(page, { timeoutMs: 20000, intervalMs: 1000 });
}

async function getJson(requestOrPage, endpoint) {
  const { response, body } = await getJsonWithRetry(requestOrPage, endpoint, {
    attempts: 4,
    retryDelayMs: 1000,
  });
  expect(response.status(), `${endpoint} should return 200`).toBe(200);
  return body;
}

test.describe.serial('Order Detail API — /api/order/:id', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(90000);
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      return;
    }

    suiteLock = await acquireSuiteLock('orders-authenticated-api');
    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await loginThroughStorefrontAuth(sharedPage, email, password);

    const ordersBody = await getJson(sharedPage.request, ORDERS_ENDPOINT);
    referenceOrder =
      ordersBody.items.find((item) => item.status?.type === 'payment_pending') ||
      ordersBody.items[0] ||
      null;

    expect(referenceOrder, 'A reference order is required to validate order detail').toBeTruthy();

    orderDetail = await getJson(sharedPage.request, `/api/order/${referenceOrder.id}`);
  });

  test.afterAll(async () => {
    await sharedContext?.close();
    await releaseSuiteLock(suiteLock);
  });

  test.beforeEach(({}, testInfo) => {
    testInfo.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'EF_USER and EF_PASS are required for order detail API tests'
    );
  });

  test('@api @orders OD01 - GET returns 200 with the expected top-level detail structure', async () => {
    expect(orderDetail, 'Response should have "id"').toHaveProperty('id');
    expect(orderDetail, 'Response should have "creation_date"').toHaveProperty('creation_date');
    expect(orderDetail, 'Response should have "subtotal"').toHaveProperty('subtotal');
    expect(orderDetail, 'Response should have "total"').toHaveProperty('total');
    expect(orderDetail, 'Response should have "discount"').toHaveProperty('discount');
    expect(orderDetail, 'Response should have "dedication"').toHaveProperty('dedication');
    expect(orderDetail, 'Response should have "status"').toHaveProperty('status');
    expect(orderDetail, 'Response should have "actions"').toHaveProperty('actions');
    expect(orderDetail, 'Response should have "delivery_data"').toHaveProperty('delivery_data');
    expect(orderDetail, 'Response should have "sender"').toHaveProperty('sender');
    expect(orderDetail, 'Response should have "addressee"').toHaveProperty('addressee');
    expect(orderDetail, 'Response should have "address"').toHaveProperty('address');
    expect(orderDetail, 'Response should have "products"').toHaveProperty('products');
    expect(orderDetail, 'Response should have "payment"').toHaveProperty('payment');
    expect(orderDetail, 'Response should have "payments"').toHaveProperty('payments');
    expect(orderDetail, 'Response should have "meta_data"').toHaveProperty('meta_data');
  });

  test('@api @orders OD02 - detail belongs to the same order selected from the customer orders list', async () => {
    expect(orderDetail.id, 'Detail order id should match the selected order from the list').toBe(referenceOrder.id);
    expect(orderDetail.status.type, 'Detail status.type should match the list status.type').toBe(referenceOrder.status.type);
    expect(orderDetail.status.title, 'Detail status.title should match the list status.title').toBe(referenceOrder.status.title);
    expect(orderDetail.addressee.name, 'Detail addressee should match the list addressee').toBe(referenceOrder.addressee.name);
    expect(orderDetail.address.id, 'Detail address id should match the list address id').toBe(referenceOrder.address.id);
    expect(orderDetail.address.city.name, 'Detail city should match the list city').toBe(referenceOrder.address.city.name);
    expect(orderDetail.address.state.name, 'Detail state should match the list state').toBe(referenceOrder.address.state.name);
  });

  test('@api @orders OD03 - monetary contract is internally consistent', async () => {
    expect(typeof orderDetail.subtotal, 'subtotal should be a number').toBe('number');
    expect(typeof orderDetail.total, 'total should be a number').toBe('number');
    expect(typeof orderDetail.discount, 'discount should be a number').toBe('number');
    expect(typeof orderDetail.delivery_data.price, 'delivery_data.price should be a number').toBe('number');

    expect(orderDetail.subtotal, 'subtotal should be >= 0').toBeGreaterThanOrEqual(0);
    expect(orderDetail.total, 'total should be >= 0').toBeGreaterThanOrEqual(0);
    expect(orderDetail.discount, 'discount should be >= 0').toBeGreaterThanOrEqual(0);
    expect(orderDetail.delivery_data.price, 'delivery_data.price should be >= 0').toBeGreaterThanOrEqual(0);

    expect(
      orderDetail.total,
      'total should equal subtotal - discount + delivery price'
    ).toBe(orderDetail.subtotal - orderDetail.discount + orderDetail.delivery_data.price);

    expect(
      orderDetail.payment.amount,
      'payment.amount should match the final total'
    ).toBe(orderDetail.total);
  });

  test('@api @orders OD04 - detail exposes dedication, sender, addressee and delivery window contract', async () => {
    expect(orderDetail.dedication, 'dedication should have "message"').toHaveProperty('message');
    expect(orderDetail.dedication, 'dedication should have "signature"').toHaveProperty('signature');
    expect(typeof orderDetail.dedication.message, 'dedication.message should be a string').toBe('string');
    expect(typeof orderDetail.dedication.signature, 'dedication.signature should be a string').toBe('string');

    expect(orderDetail.sender, 'sender should have "phone_number"').toHaveProperty('phone_number');
    expect(orderDetail.sender, 'sender should have "lada"').toHaveProperty('lada');
    expect(orderDetail.addressee, 'addressee should have "phone_number"').toHaveProperty('phone_number');
    expect(orderDetail.addressee, 'addressee should have "lada"').toHaveProperty('lada');

    expect(orderDetail.delivery_data, 'delivery_data should have "date"').toHaveProperty('date');
    expect(orderDetail.delivery_data, 'delivery_data should have "time_delivery_windows"').toHaveProperty('time_delivery_windows');
    expect(
      orderDetail.delivery_data.date,
      'delivery_data.date should be a YYYY-MM-DD string'
    ).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(
      orderDetail.delivery_data.time_delivery_windows.time_start,
      'time_start should be an HH:MM:SS string'
    ).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(
      orderDetail.delivery_data.time_delivery_windows.time_end,
      'time_end should be an HH:MM:SS string'
    ).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(
      typeof orderDetail.delivery_data.time_delivery_windows.is_expired,
      'time_delivery_windows.is_expired should be a boolean'
    ).toBe('boolean');
  });

  test('@api @orders OD05 - products contract is complete and consistent with count', async () => {
    expect(orderDetail.products, 'products should have "count"').toHaveProperty('count');
    expect(orderDetail.products, 'products should have "items"').toHaveProperty('items');
    expect(Array.isArray(orderDetail.products.items), 'products.items should be an array').toBe(true);
    expect(orderDetail.products.items.length, 'products.items.length should match products.count').toBe(orderDetail.products.count);
    expect(orderDetail.products.count, 'products.count should be > 0').toBeGreaterThan(0);

    const firstProduct = orderDetail.products.items[0];
    expect(firstProduct, 'First product should have "id"').toHaveProperty('id');
    expect(firstProduct, 'First product should have "name"').toHaveProperty('name');
    expect(firstProduct, 'First product should have "sku"').toHaveProperty('sku');
    expect(firstProduct, 'First product should have "price"').toHaveProperty('price');
    expect(firstProduct, 'First product should have "quantity"').toHaveProperty('quantity');
    expect(firstProduct, 'First product should have "currency"').toHaveProperty('currency');
    expect(firstProduct, 'First product should have "pictures"').toHaveProperty('pictures');

    expect(typeof firstProduct.name, 'product.name should be a string').toBe('string');
    expect(firstProduct.name.length, 'product.name should not be empty').toBeGreaterThan(0);
    expect(Number(firstProduct.price), 'product.price should be numeric').toBeGreaterThan(0);
    expect(firstProduct.quantity, 'product.quantity should be >= 1').toBeGreaterThanOrEqual(1);
    expect(firstProduct.pictures.items.length, 'product should expose at least one picture').toBeGreaterThan(0);
    expect(firstProduct.pictures.items[0].image.content, 'first product image should be an https URL').toMatch(/^https:\/\//);
  });

  test('@api @orders OD06 - payment contract includes method, amount and commercial identifiers', async () => {
    expect(orderDetail.payment, 'payment should have "method"').toHaveProperty('method');
    expect(orderDetail.payment, 'payment should have "image"').toHaveProperty('image');
    expect(orderDetail.payment, 'payment should have "amount"').toHaveProperty('amount');
    expect(orderDetail.payment, 'payment should have "currency"').toHaveProperty('currency');

    expect(orderDetail.payment.method, 'payment.method should have "id"').toHaveProperty('id');
    expect(orderDetail.payment.method, 'payment.method should have "type"').toHaveProperty('type');
    expect(orderDetail.payment.method, 'payment.method should have "name"').toHaveProperty('name');
    expect(typeof orderDetail.payment.method.name, 'payment.method.name should be a string').toBe('string');
    expect(orderDetail.payment.method.name.length, 'payment.method.name should not be empty').toBeGreaterThan(0);
    expect(orderDetail.payment.image.content, 'payment image should be an https URL').toMatch(/^https:\/\//);
  });

  test('@api @orders OD07 - anonymous GET returns a non-200 error because the endpoint requires auth', async ({ request }) => {
    const response = await request.get(`/api/order/${referenceOrder.id}`);

    expect(
      response.status(),
      'Anonymous GET to order detail should not return 200'
    ).not.toBe(200);
  });
});
