/**
 * Shopping Cart Shipping API - PUT /api/shopping-cart/shipping
 *
 * Sets or clears the selected delivery date and schedule for the cart.
 * Called automatically by the cart page when the user selects a delivery date,
 * or when the cart is first loaded (to clear any previous stale date).
 *
 * Request body:
 *   {
 *     date: string | null,          // ISO date "2026-04-10" or null to clear
 *     location: { storeId: number, cityId: number }
 *   }
 *
 * Response: 204 No Content on success.
 *
 * Requires:
 *  1. Authenticated session (EF_USER / EF_PASS)
 *  2. A product in the cart (the cart must exist with a city/store context)
 *
 * All tests share a single login + cart setup via beforeAll to avoid
 * redundant full-flow setups per test.
 */
const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

let sharedPage = null;
let sharedContext = null;
let storeId = 1;
let cityId = 15696; // Monterrey fallback
const KNOWN_PRODUCT_ID = 3; // "Clásico Amor con 12 Rosas Rojas" — stable test product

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

async function seedCartWithKnownProduct(page) {
    await page.request.delete(`/api/shopping-cart/product/${KNOWN_PRODUCT_ID}`, {
        data: { location: { storeId, cityId } },
        failOnStatusCode: false,
    }).catch(() => {});

    const addResponse = await page.request.post('/api/shopping-cart/product', {
        data: addProductPayload(),
    });
    expect(addResponse.status(), 'Adding the known product to cart should return 204').toBe(204);

    const cartResponse = await page.request.get('/api/shopping-cart');
    expect(cartResponse.status()).toBe(200);
    const cart = await cartResponse.json();
    expect(cart.products.count, 'Seeded cart should contain at least one product').toBeGreaterThan(0);
}

test.describe.serial('Shopping Cart Shipping API - PUT /api/shopping-cart/shipping', () => {

    test.beforeAll(async ({ browser }) => {
        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        sharedContext = await browser.newContext();
        sharedPage = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);

        // Login
        await loginPage.login(email, password);
        await expect(sharedPage.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

        // Navigate to city page to populate efldl cookie (storeId / cityId)
        await sharedPage.goto('/florerias-nuevo-leon/monterrey', { waitUntil: 'domcontentloaded' });
        await sharedPage.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});

        const cookies = await sharedContext.cookies();
        const efldl = cookies.find(c => c.name === 'efldl');
        if (efldl) {
            try {
                const parsed = JSON.parse(decodeURIComponent(efldl.value));
                storeId = parsed.store?.id ?? storeId;
                cityId  = parsed.city?.id  ?? cityId;
            } catch (_) {}
        }

        // Seed the cart through the API to avoid catalog/overlay flakiness in setup.
        await seedCartWithKnownProduct(sharedPage);
    });

    test.afterAll(async () => {
        if (sharedPage) {
            await sharedPage.request.delete(`/api/shopping-cart/product/${KNOWN_PRODUCT_ID}`, {
                data: { location: { storeId, cityId } },
                failOnStatusCode: false,
            }).catch(() => {});
        }
        await sharedContext?.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for shipping tests'
        );
    });

    test('SS01 - PUT with date=null (clear delivery date) returns 204', async () => {
        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: null, location: { storeId, cityId } },
        });
        expect(res.status(), 'PUT with date=null should return 204 No Content').toBe(204);
    });

    test('SS02 - after PUT date=null, cart delivery_data.date is null', async () => {
        const cartRes = await sharedPage.request.get('/api/shopping-cart');
        expect(cartRes.status()).toBe(200);
        const cart = await cartRes.json();

        expect(cart, 'Cart should have "delivery_data"').toHaveProperty('delivery_data');
        expect(
            cart.delivery_data.date,
            'delivery_data.date should be null after clearing'
        ).toBeNull();
    });

    test('SS03 - PUT with a valid future date returns 204', async () => {
        // Use a date 7 days from now to avoid same-day scheduling restrictions
        const futureDate = new Date();
        futureDate.setDate(futureDate.getDate() + 7);
        const dateStr = futureDate.toISOString().split('T')[0]; // "YYYY-MM-DD"

        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: dateStr, location: { storeId, cityId } },
        });
        expect(res.status(), `PUT with date "${dateStr}" should return 204`).toBe(204);
    });

    test('SS04 - after PUT with future date, cart reflects the selected date', async () => {
        // Poll the cart up to ~3 s — the PUT write may not be instantly visible
        // on a subsequent GET due to server-side async processing.
        let cart;
        await expect.poll(async () => {
            const cartRes = await sharedPage.request.get('/api/shopping-cart');
            expect(cartRes.status()).toBe(200);
            cart = await cartRes.json();
            return cart.delivery_data?.date !== null;
        }, {
            message: 'delivery_data.date should be non-null after PUT with a valid date',
            timeout: 5000,
            intervals: [500, 500, 500, 500, 500, 500, 500, 500, 500, 500],
        }).toBe(true);

        expect(cart, 'Cart should have "delivery_data"').toHaveProperty('delivery_data');
        expect(
            typeof cart.delivery_data.date,
            'delivery_data.date should be a string'
        ).toBe('string');
    });

    test('SS05 - PUT without location body returns 4xx', async () => {
        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: null },
        });
        expect(
            res.status(),
            'PUT without location should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
        expect(res.status()).toBeLessThan(500);
    });

    test('SS06 - cleanup: clear delivery date back to null', async () => {
        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: null, location: { storeId, cityId } },
        });
        expect(res.status(), 'Final cleanup PUT should return 204').toBe(204);
    });

});
