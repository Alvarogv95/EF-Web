/**
 * Customer Address API — GET /api/customer/address
 *
 * Returns the list of saved delivery addresses for the authenticated user.
 * Used in the checkout flow to let the customer pick or confirm where to send
 * the order.
 *
 * Response shape:
 *   {
 *     count: number,
 *     items: [{
 *       id: number,
 *       last_used: boolean,         // whether this was the most-recently used address
 *       order_in_progress: boolean, // whether an active order is tied to this address
 *       used_in_order_id: number,   // order ID using this address (may be null)
 *       order_city_match: boolean,  // whether this address city matches the current cart city
 *       addressee: {
 *         name: string,
 *         phone: string,
 *         phone_number: string,
 *         lada: string             // international dial code, e.g. "+52"
 *       },
 *       address: {
 *         id: number,
 *         street: string,
 *         number: string,
 *         neighborhood: string,
 *         zip_code: string,
 *         comments: string,
 *         state:    { id: number, name: string },
 *         city:     { id: number, name: string },
 *         type:     { id: number, name: string, description: string, image: { type, content, text } },
 *         location: { latitude: string, longitude: string }
 *       }
 *     }],
 *     meta_data: { notifications, server, selected_city, selected_store,
 *                  client_channel, client_hashed_id, is_new_customer }
 *   }
 *
 * Authentication: REQUIRED — returns 500 without an active session.
 *
 * The QA test account has pre-existing saved addresses so count > 0 is expected.
 * All tests share a single login via beforeAll to keep runtime minimal.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato de direcciones del cliente autenticado.
// Validaciones clave:
// 1) Lectura/estructura de direcciones con campos requeridos.
// 2) Consistencia de tipos y valores minimos de direccion/contacto.
const { LoginPage }    = require('../../../pages/login.page');

const ENDPOINT = '/api/customer/address';

let sharedContext = null;
let sharedPage    = null;
let addressBody   = null;

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe.serial('Customer Address API — /api/customer/address', () => {

    test.beforeAll(async ({ browser }) => {
        const email    = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        sharedContext = await browser.newContext();
        sharedPage    = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);
        await loginPage.login(email, password);
        await expect(
            sharedPage.getByTestId('user-menu-activator'),
            'User should be logged in before fetching addresses'
        ).toContainText(/hola/i, { timeout: 15000 });

        // Fetch addresses once — shared across all tests
        const res = await sharedPage.request.get(ENDPOINT);
        expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
        addressBody = await res.json();
    });

    test.afterAll(async () => {
        await sharedContext?.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for customer address tests'
        );
    });

    // ─── CA01 – top-level structure ───────────────────────────────────────────

    test('@api @clients @addresses CA01 - GET returns 200 with count, items and meta_data', async () => {
        expect(addressBody, 'Response should have "count"').toHaveProperty('count');
        expect(addressBody, 'Response should have "items"').toHaveProperty('items');
        expect(addressBody, 'Response should have "meta_data"').toHaveProperty('meta_data');

        expect(typeof addressBody.count, 'count should be a number').toBe('number');
        expect(Array.isArray(addressBody.items), 'items should be an array').toBe(true);
    });

    // ─── CA02 – count / length consistency ───────────────────────────────────

    test('@api @clients @addresses CA02 - count matches items array length', async () => {
        expect(addressBody.items.length, 'items.length should equal count').toBe(addressBody.count);
    });

    // ─── CA03 – QA account has saved addresses ────────────────────────────────

    test('@api @clients @addresses CA03 - QA test account has at least one saved address', async () => {
        expect(
            addressBody.count,
            'The QA account should have at least 1 saved address'
        ).toBeGreaterThan(0);
    });

    // ─── CA04 – top-level item fields ────────────────────────────────────────

    test('@api @clients @addresses CA04 - each address item has required top-level fields with correct types', async () => {
        for (const item of addressBody.items) {
            expect(item, 'Item should have "id"').toHaveProperty('id');
            expect(item, 'Item should have "last_used"').toHaveProperty('last_used');
            expect(item, 'Item should have "order_in_progress"').toHaveProperty('order_in_progress');
            expect(item, 'Item should have "order_city_match"').toHaveProperty('order_city_match');
            expect(item, 'Item should have "addressee"').toHaveProperty('addressee');
            expect(item, 'Item should have "address"').toHaveProperty('address');

            expect(typeof item.id, `item.id should be a number (got item ${item.id})`).toBe('number');
            expect(typeof item.last_used, `item.last_used should be a boolean`).toBe('boolean');
            expect(typeof item.order_in_progress, `item.order_in_progress should be a boolean`).toBe('boolean');
            expect(typeof item.order_city_match, `item.order_city_match should be a boolean`).toBe('boolean');
        }
    });

    // ─── CA05 – addressee shape ───────────────────────────────────────────────

    test('@api @clients @addresses CA05 - each addressee has name, phone_number and lada', async () => {
        for (const item of addressBody.items) {
            const { addressee } = item;

            expect(addressee, 'addressee should have "name"').toHaveProperty('name');
            expect(addressee, 'addressee should have "phone_number"').toHaveProperty('phone_number');
            expect(addressee, 'addressee should have "lada"').toHaveProperty('lada');
            expect(addressee, 'addressee should have "phone"').toHaveProperty('phone');

            expect(typeof addressee.name, 'addressee.name should be a string').toBe('string');
            expect(addressee.name.length, `addressee.name should not be empty (item ${item.id})`).toBeGreaterThan(0);
            expect(typeof addressee.lada, 'addressee.lada should be a string').toBe('string');
            // lada must be a valid international dial code, e.g. "+52"
            expect(
                addressee.lada,
                `addressee.lada "${addressee.lada}" should match dial-code format`
            ).toMatch(/^\+\d+$/);
        }
    });

    // ─── CA06 – address shape ─────────────────────────────────────────────────

    test('@api @clients @addresses CA06 - each address has street, number, neighborhood, zip_code, state and city', async () => {
        for (const item of addressBody.items) {
            const { address } = item;

            expect(address, 'address should have "id"').toHaveProperty('id');
            expect(address, 'address should have "street"').toHaveProperty('street');
            expect(address, 'address should have "number"').toHaveProperty('number');
            expect(address, 'address should have "neighborhood"').toHaveProperty('neighborhood');
            expect(address, 'address should have "zip_code"').toHaveProperty('zip_code');
            expect(address, 'address should have "state"').toHaveProperty('state');
            expect(address, 'address should have "city"').toHaveProperty('city');

            expect(typeof address.id, 'address.id should be a number').toBe('number');
            expect(typeof address.street, 'address.street should be a string').toBe('string');
            expect(typeof address.zip_code, 'address.zip_code should be a string').toBe('string');

            // state and city must have id + name
            for (const nested of [address.state, address.city]) {
                expect(nested, 'state/city should have "id"').toHaveProperty('id');
                expect(nested, 'state/city should have "name"').toHaveProperty('name');
                expect(typeof nested.id, 'state/city.id should be a number').toBe('number');
                expect(typeof nested.name, 'state/city.name should be a string').toBe('string');
                expect(nested.name.length, 'state/city.name should not be empty').toBeGreaterThan(0);
            }
        }
    });

    // ─── CA07 – address type ──────────────────────────────────────────────────

    test('@api @clients @addresses CA07 - address.type has id, name, description and image with valid URL', async () => {
        for (const item of addressBody.items) {
            const { type } = item.address;

            expect(type, 'address.type should have "id"').toHaveProperty('id');
            expect(type, 'address.type should have "name"').toHaveProperty('name');
            expect(type, 'address.type should have "description"').toHaveProperty('description');
            expect(type, 'address.type should have "image"').toHaveProperty('image');

            expect(typeof type.id, 'type.id should be a number').toBe('number');
            expect(typeof type.name, 'type.name should be a string').toBe('string');
            expect(type.name.length, `type.name should not be empty (item ${item.id})`).toBeGreaterThan(0);

            expect(type.image.content, 'type.image.content should start with https://').toMatch(/^https:\/\//);
        }
    });

    // ─── CA08 – address location ──────────────────────────────────────────────

    test('@api @clients @addresses CA08 - address.location has valid latitude and longitude strings', async () => {
        for (const item of addressBody.items) {
            const { location } = item.address;
            if (!location) continue; // location is optional in some entries

            expect(location, 'location should have "latitude"').toHaveProperty('latitude');
            expect(location, 'location should have "longitude"').toHaveProperty('longitude');

            // Latitude: -90 to 90, Longitude: -180 to 180
            const lat = parseFloat(location.latitude);
            const lng = parseFloat(location.longitude);
            expect(isNaN(lat), `latitude "${location.latitude}" should be numeric`).toBe(false);
            expect(isNaN(lng), `longitude "${location.longitude}" should be numeric`).toBe(false);
            expect(lat, 'latitude should be between -90 and 90').toBeGreaterThanOrEqual(-90);
            expect(lat, 'latitude should be between -90 and 90').toBeLessThanOrEqual(90);
            expect(lng, 'longitude should be between -180 and 180').toBeGreaterThanOrEqual(-180);
            expect(lng, 'longitude should be between -180 and 180').toBeLessThanOrEqual(180);
        }
    });

    // ─── CA09 – exactly one last_used address ─────────────────────────────────

    test('@api @clients @addresses CA09 - exactly one address has last_used = true', async () => {
        const lastUsed = addressBody.items.filter(item => item.last_used === true);
        expect(
            lastUsed.length,
            'Exactly one address should have last_used = true'
        ).toBe(1);
    });

    // ─── CA10 – anonymous request ─────────────────────────────────────────────

    test('@api @clients @addresses CA10 - anonymous GET returns 4xx or 5xx (endpoint requires auth)', async ({ request }) => {
        const res = await request.get(ENDPOINT);
        expect(
            res.status(),
            'Anonymous GET to customer/address should return an error (not 200)'
        ).not.toBe(200);
    });

});
