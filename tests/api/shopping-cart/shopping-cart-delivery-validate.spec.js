/**
 * Shopping Cart Delivery Validate API — GET /api/shopping-cart/delivery/validate
 *
 * Contrato esperado:
 * - Valida si una fecha + horario siguen disponibles para el carrito.
 * - El storefront usa cityId/storeId como query params para mapear los headers
 *   requeridos por el core de availability.
 * - Un bloque válido responde 204 No Content.
 * - Bloques o fechas inválidas responden 422 con keys de negocio como:
 *   "blocks.not_available", "date.not_schedule" o "schedule.time_regex".
 *
 * Autenticación:
 * - Requerida. En QA una petición anónima actualmente responde 500, por lo que
 *   aquí validamos el contrato autenticado estable del endpoint.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de validacion de entrega del carrito.
// Validaciones clave:
// 1) Respuesta coherente para combinaciones de direccion/fecha/horario.
// 2) Senales claras de disponibilidad o restriccion de entrega.
const {
  parseJsonResponse,
  requestWithRetry,
  waitForAuthenticatedSession,
} = require('../../helpers/api-resilience.helper');

const ENDPOINT = '/api/shopping-cart/delivery/validate';
const STORE_ID = 1;
const CITY_ID = 15696; // Monterrey
const VALID_TIME_START = '12:00PM';
const VALID_TIME_END = '5:00PM';
const VALID_SCHEDULE = `${VALID_TIME_START} - ${VALID_TIME_END}`;
const INVALID_SCHEDULE = '1:00AM - 2:00AM';
const MALFORMED_SCHEDULE = 'bad-block';
const PAST_DATE = '2020-01-01';

let sharedContext = null;
let sharedPage = null;
let validDate = null;

function toDateStringWithOffset(daysAhead) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysAhead);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildEndpoint(params = {}) {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }

    searchParams.set(key, String(value));
  }

  return `${ENDPOINT}?${searchParams.toString()}`;
}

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

async function requestValidate(requestOrPage, params = {}) {
  const response = await requestWithRetry(requestOrPage, 'get', buildEndpoint(params), {
    attempts: 4,
    retryDelayMs: 1000,
  });
  const { text, body } = await parseJsonResponse(response);

  return { response, body, text };
}

function extractErrorKeys(body) {
  const nestedErrors = body?.data?.error?.errors;
  if (Array.isArray(nestedErrors)) {
    return nestedErrors
      .map((errorItem) => errorItem?.key)
      .filter(Boolean);
  }

  const message = body?.data?.error?.message || body?.error?.message || '';
  return [...message.matchAll(/Key:\s*([A-Za-z0-9._-]+)/g)].map((match) => match[1]);
}

function extractErrorMessage(body) {
  const nestedErrors = body?.data?.error?.errors;
  if (Array.isArray(nestedErrors) && nestedErrors.length > 0) {
    return nestedErrors.map((errorItem) => errorItem?.message).filter(Boolean).join(' | ');
  }

  return body?.data?.error?.message || body?.error?.message || '';
}

async function findFirstValidDate(requestOrPage) {
  for (let offset = 2; offset <= 14; offset++) {
    const candidateDate = toDateStringWithOffset(offset);
    const { response } = await requestValidate(requestOrPage, {
      date: candidateDate,
      time_start: VALID_TIME_START,
      time_end: VALID_TIME_END,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    if (response.status() === 204) {
      return candidateDate;
    }
  }

  throw new Error(
    'Could not find a valid future delivery date for /api/shopping-cart/delivery/validate using the stable QA schedule.'
  );
}

test.describe.serial('Shopping Cart Delivery Validate API — /api/shopping-cart/delivery/validate', () => {
  test.beforeAll(async ({ browser }) => {
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      return;
    }

    sharedContext = await browser.newContext();
    sharedPage = await sharedContext.newPage();

    await loginThroughStorefrontAuth(sharedPage, email, password);
    validDate = await findFirstValidDate(sharedPage.request);
  });

  test.afterAll(async () => {
    await sharedContext?.close();
  });

  test.beforeEach(({}, testInfo) => {
    testInfo.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'EF_USER and EF_PASS are required for shopping-cart delivery validation tests'
    );
  });

  test('@api @cart @location @calendar @shipping DV01 - GET returns 204 for a valid date + time_start/time_end combination', async () => {
    const { response, text } = await requestValidate(sharedPage.request, {
      date: validDate,
      time_start: VALID_TIME_START,
      time_end: VALID_TIME_END,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'A valid delivery block should return 204').toBe(204);
    expect(text.length, '204 response body should be empty').toBe(0);
  });

  test('@api @cart @location @calendar @shipping DV02 - GET also accepts the shorthand "schedule" query param', async () => {
    const { response, text } = await requestValidate(sharedPage.request, {
      date: validDate,
      schedule: VALID_SCHEDULE,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'A valid schedule string should return 204').toBe(204);
    expect(text.length, '204 response body should be empty').toBe(0);
  });

  test('@api @cart @location @calendar @shipping DV03 - malformed schedule format returns 422 with schedule.time_regex', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      date: validDate,
      schedule: MALFORMED_SCHEDULE,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'Malformed schedule should return 422').toBe(422);
    expect(
      extractErrorKeys(body),
      'Malformed schedule should expose the schedule.time_regex validation key'
    ).toContain('schedule.time_regex');
  });

  test('@api @cart @location @calendar @shipping DV04 - unavailable schedule returns 422 with blocks.not_available', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      date: validDate,
      schedule: INVALID_SCHEDULE,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'Unavailable schedule should return 422').toBe(422);
    expect(
      extractErrorKeys(body),
      'Unavailable schedule should expose the blocks.not_available business key'
    ).toContain('blocks.not_available');
    expect(
      extractErrorMessage(body),
      'The unavailable-schedule error should mention the available blocks'
    ).toContain('disponible');
  });

  test('@api @cart @location @calendar @shipping DV05 - unavailable past date returns 422 with date.not_schedule', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      date: PAST_DATE,
      time_start: VALID_TIME_START,
      time_end: VALID_TIME_END,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'Past/unavailable delivery date should return 422').toBe(422);
    expect(
      extractErrorKeys(body),
      'Unavailable delivery date should expose the date.not_schedule business key'
    ).toContain('date.not_schedule');
  });

  test('@api @cart @location @calendar @shipping DV06 - omitting schedule and time block fields returns the required_without validation keys', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      date: validDate,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    const errorKeys = extractErrorKeys(body);

    expect(response.status(), 'Missing schedule/time fields should return 422').toBe(422);
    expect(errorKeys).toContain('time_start.required_without_all');
    expect(errorKeys).toContain('time_end.required_without_all');
    expect(errorKeys).toContain('schedule.required_without_all');
  });

  test('@api @cart @location @calendar @shipping DV07 - omitting date returns 422 with date.required', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      time_start: VALID_TIME_START,
      time_end: VALID_TIME_END,
      cityId: CITY_ID,
      storeId: STORE_ID,
    });

    expect(response.status(), 'Missing date should return 422').toBe(422);
    expect(
      extractErrorKeys(body),
      'Missing date should expose the date.required validation key'
    ).toContain('date.required');
  });

  test('@api @cart @location @calendar @shipping DV08 - invalid cityId/storeId returns 422 with exists validation errors', async () => {
    const { response, body } = await requestValidate(sharedPage.request, {
      date: validDate,
      time_start: VALID_TIME_START,
      time_end: VALID_TIME_END,
      cityId: 99999,
      storeId: 99999,
    });

    const errorKeys = extractErrorKeys(body);

    expect(response.status(), 'Invalid cityId/storeId should return 422').toBe(422);
    expect(
      errorKeys.some((key) => key.endsWith('.exists')),
      `Expected at least one ".exists" validation key, received: ${JSON.stringify(errorKeys)}`
    ).toBe(true);
  });
});
