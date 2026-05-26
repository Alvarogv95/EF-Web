/**
 * Restricted Date API - GET /api/state-city/restricted-date
 *
 * Returns the list of dates on which delivery is NOT available for a given
 * store + city combination in a specific month. Called automatically by the
 * delivery date picker in the cart page — the calendar disables these dates
 * so the customer cannot select them.
 *
 * Required query params:
 *   storeId — numeric store ID (e.g. 1 for "Nuevo León")
 *   cityId  — numeric city ID  (e.g. 15696 for "Monterrey")
 *   year    — 4-digit year     (e.g. 2026)
 *   month   — 1-based month    (e.g. 4 for April)
 *
 * Response shape:
 *   {
 *     count: number,
 *     items: { date: string }[],  // each item has a "date" field "YYYY-MM-DD"
 *     meta_data: {
 *       notifications: { unread_count: number },
 *       server:        { time: string, timezone: string },
 *       selected_city: { city_id, name, slug, currency, time, timezone },
 *       selected_store: { id, name, slug }
 *     }
 *   }
 *
 * count: 0 and items: [] is the normal condition when no days are blocked.
 * When items is non-empty each element is a "YYYY-MM-DD" date string.
 *
 * Authentication: requires an active session (cookies). Anonymous requests
 * may still return 200 when storeId/cityId are valid — the endpoint does NOT
 * expose user-specific data, so it behaves as a semi-public endpoint.
 *
 * All tests share a single login + city-navigation step via beforeAll so that
 * the efldl cookie (store/city context) is set before making API calls.
 * If EF_USER / EF_PASS are absent the tests are skipped automatically.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar restricciones de fecha por estado/ciudad en endpoints de ubicacion.
// Validaciones clave:
// 1) Respuesta consistente para fechas restringidas/no restringidas.
// 2) Reglas de disponibilidad de fecha alineadas al contrato esperado.
const { LoginPage } = require('../../../pages/login.page');

const ENDPOINT  = '/api/state-city/restricted-date';
const STORE_ID  = 1;
const CITY_ID   = 15696; // Monterrey

let sharedPage    = null;
let sharedContext = null;

// Helpers ─────────────────────────────────────────────────────────────────────

function buildUrl(overrides = {}) {
    const now = new Date();
    const params = new URLSearchParams({
        storeId: String(STORE_ID),
        cityId:  String(CITY_ID),
        year:    String(now.getFullYear()),
        month:   String(now.getMonth() + 1), // getMonth() is 0-based
        ...overrides,
    });
    return `${ENDPOINT}?${params}`;
}

async function getRestrictedDates(overrides = {}) {
    const res = await sharedPage.request.get(buildUrl(overrides));
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return res.json();
}

// Suite ───────────────────────────────────────────────────────────────────────

test.describe.serial('Restricted Date API - /api/state-city/restricted-date', () => {

    test.beforeAll(async ({ browser }) => {
        const email    = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        sharedContext = await browser.newContext();
        sharedPage    = await sharedContext.newPage();

        // Login so session cookies are established
        const loginPage = new LoginPage(sharedPage);
        await loginPage.login(email, password);
        await expect(
            sharedPage.getByTestId('user-menu-activator'),
            'User should be logged in'
        ).toContainText(/hola/i, { timeout: 15_000 });

        // Navigate to the city page to set the efldl cookie (store/city context)
        await sharedPage.goto('/florerias-nuevo-leon/monterrey', { waitUntil: 'domcontentloaded' });
        await sharedPage.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    });

    test.afterAll(async () => {
        await sharedContext?.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for restricted-date tests'
        );
    });

    // ─── Top-level structure ─────────────────────────────────────────────────

    test('@api @location @calendar RD01 - GET returns 200 with count, items and meta_data', async () => {
        const body = await getRestrictedDates();

        expect(body, 'Response should have "count"').toHaveProperty('count');
        expect(body, 'Response should have "items"').toHaveProperty('items');
        expect(body, 'Response should have "meta_data"').toHaveProperty('meta_data');

        expect(typeof body.count, 'count should be a number').toBe('number');
        expect(Array.isArray(body.items), 'items should be an array').toBe(true);
        expect(typeof body.meta_data, 'meta_data should be an object').toBe('object');
    });

    test('@api @location @calendar RD02 - count matches items array length', async () => {
        const { count, items } = await getRestrictedDates();

        expect(
            items.length,
            'items.length should equal count'
        ).toBe(count);
    });

    // ─── meta_data.selected_city ─────────────────────────────────────────────

    test('@api @location @calendar RD03 - meta_data.selected_city has required fields with correct types', async () => {
        const { meta_data } = await getRestrictedDates();
        const city = meta_data.selected_city;

        expect(meta_data, 'meta_data should have "selected_city"').toHaveProperty('selected_city');

        expect(city, 'selected_city should have "city_id"').toHaveProperty('city_id');
        expect(city, 'selected_city should have "name"').toHaveProperty('name');
        expect(city, 'selected_city should have "slug"').toHaveProperty('slug');
        expect(city, 'selected_city should have "currency"').toHaveProperty('currency');
        expect(city, 'selected_city should have "time"').toHaveProperty('time');
        expect(city, 'selected_city should have "timezone"').toHaveProperty('timezone');

        expect(typeof city.city_id, 'city_id should be a number').toBe('number');
        expect(city.city_id, 'city_id should match the requested cityId').toBe(CITY_ID);
        expect(typeof city.name, 'name should be a string').toBe('string');
        expect(city.name.length, 'name should not be empty').toBeGreaterThan(0);
        expect(typeof city.slug, 'slug should be a string').toBe('string');
        expect(city.currency, 'currency should be "MXN"').toBe('MXN');
        expect(typeof city.timezone, 'timezone should be a string').toBe('string');
        expect(city.timezone.length, 'timezone should not be empty').toBeGreaterThan(0);
    });

    // ─── meta_data.selected_store ────────────────────────────────────────────

    test('@api @location @calendar RD04 - meta_data.selected_store has id, name and slug', async () => {
        const { meta_data } = await getRestrictedDates();
        const store = meta_data.selected_store;

        expect(meta_data, 'meta_data should have "selected_store"').toHaveProperty('selected_store');

        expect(store, 'selected_store should have "id"').toHaveProperty('id');
        expect(store, 'selected_store should have "name"').toHaveProperty('name');
        expect(store, 'selected_store should have "slug"').toHaveProperty('slug');

        expect(typeof store.id, 'store.id should be a number').toBe('number');
        expect(store.id, 'store.id should match the requested storeId').toBe(STORE_ID);
        expect(typeof store.name, 'store.name should be a string').toBe('string');
        expect(store.name.length, 'store.name should not be empty').toBeGreaterThan(0);
        expect(typeof store.slug, 'store.slug should be a string').toBe('string');
    });

    // ─── meta_data.server ────────────────────────────────────────────────────

    test('@api @location @calendar RD05 - meta_data.server.time is a valid ISO 8601 datetime string', async () => {
        const { meta_data } = await getRestrictedDates();
        const server = meta_data.server;

        expect(meta_data, 'meta_data should have "server"').toHaveProperty('server');
        expect(server, 'server should have "time"').toHaveProperty('time');
        expect(server, 'server should have "timezone"').toHaveProperty('timezone');

        // ISO 8601 datetime with timezone offset, e.g. "2026-04-02T19:44:49+00:00"
        expect(
            server.time,
            'server.time should be a valid ISO 8601 datetime string'
        ).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

        const parsed = new Date(server.time);
        expect(
            isNaN(parsed.getTime()),
            'server.time should parse to a valid Date'
        ).toBe(false);
    });

    // ─── items format (when non-empty) ───────────────────────────────────────

    test('@api @location @calendar RD06 - each restricted date item (if any) is a YYYY-MM-DD string', async () => {
        const { items, count } = await getRestrictedDates();

        if (count === 0) {
            // No restricted dates this month — this is the normal condition.
            // Verify the array is truly empty and move on.
            expect(items.length, 'When count is 0, items should be empty').toBe(0);
            return;
        }

        for (const item of items) {
            // Each item is an object with a "date" field: { date: "YYYY-MM-DD" }
            expect(item, 'Each item should have a "date" field').toHaveProperty('date');
            expect(typeof item.date, 'item.date should be a string').toBe('string');
            expect(
                item.date,
                `"${item.date}" should match YYYY-MM-DD format`
            ).toMatch(/^\d{4}-\d{2}-\d{2}$/);

            const parsed = new Date(item.date);
            expect(
                isNaN(parsed.getTime()),
                `"${item.date}" should be a valid calendar date`
            ).toBe(false);
        }
    });

    // ─── Adjacent month ───────────────────────────────────────────────────────

    test('@api @location @calendar RD07 - querying next month also returns 200 with valid structure', async () => {
        const now = new Date();
        const nextMonth = now.getMonth() + 2 > 12
            ? { year: now.getFullYear() + 1, month: 1 }
            : { year: now.getFullYear(), month: now.getMonth() + 2 };

        const res = await sharedPage.request.get(buildUrl({
            year:  String(nextMonth.year),
            month: String(nextMonth.month),
        }));
        expect(res.status(), 'Querying next month should return 200').toBe(200);

        const body = await res.json();
        expect(body, 'Next-month response should have "count"').toHaveProperty('count');
        expect(body, 'Next-month response should have "items"').toHaveProperty('items');
        expect(body.items.length, 'items.length should equal count').toBe(body.count);
    });

    // ─── Missing params ───────────────────────────────────────────────────────

    test('@api @location @calendar RD08 - GET without storeId/cityId returns 4xx', async () => {
        // Build URL with only year/month — omit storeId and cityId
        const now = new Date();
        const url = `${ENDPOINT}?year=${now.getFullYear()}&month=${now.getMonth() + 1}`;
        const res = await sharedPage.request.get(url);

        expect(
            res.status(),
            'GET without storeId/cityId should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
        expect(res.status()).toBeLessThan(500);
    });

});
