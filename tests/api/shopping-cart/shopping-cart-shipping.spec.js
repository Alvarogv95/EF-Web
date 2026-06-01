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

// Objetivo:
// Validar el contrato de informacion de envio asociada al carrito.
// Validaciones clave:
// 1) Campos de envio presentes y con formato esperado.
// 2) Coherencia de costo/ventana/reglas de envio en la respuesta.
const { LoginPage } = require('../../../pages/login.page');
const {
    KNOWN_PRODUCT_ID,
    clearProductFromCart,
    resolveCartLocation,
    seedCartWithKnownProduct,
} = require('../../helpers/cart-api.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

let sharedPage = null;
let sharedContext = null;
let storeId = 1;
let cityId = 15696; // Monterrey fallback
let suiteLock = null;

async function clearDeliveryDate() {
    return sharedPage.request.put('/api/shopping-cart/shipping', {
        data: { date: null, location: { storeId, cityId } },
    });
}

function buildFutureDate(daysAhead = 7) {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + daysAhead);
    return futureDate.toISOString().split('T')[0];
}

async function setDeliveryDate(dateStr) {
    return sharedPage.request.put('/api/shopping-cart/shipping', {
        data: { date: dateStr, location: { storeId, cityId } },
    });
}

test.describe.serial('Shopping Cart Shipping API - PUT /api/shopping-cart/shipping', () => {

    test.beforeAll(async ({ browser }) => {
        test.setTimeout(90000);

        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        suiteLock = await acquireSuiteLock('cart-authenticated-api');
        sharedContext = await browser.newContext();
        sharedPage = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);

        // Login
        await loginPage.login(email, password);
        await expect(sharedPage.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

        // Navigate to city page to populate efldl cookie (storeId / cityId)
        const cartLocation = await resolveCartLocation(sharedPage, sharedContext);
        storeId = cartLocation.storeId;
        cityId = cartLocation.cityId;

        // Seed the cart through the API to avoid catalog/overlay flakiness in setup.
        await seedCartWithKnownProduct(sharedPage, { storeId, cityId });
    });

    test.afterAll(async () => {
        if (sharedPage) {
            await clearProductFromCart(sharedPage, { storeId, cityId, productId: KNOWN_PRODUCT_ID }).catch(() => {});
        }
        await sharedContext?.close();
        await releaseSuiteLock(suiteLock);
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for shipping tests'
        );
    });

    test('@api @cart @location @shipping SS01 - PUT with date=null (clear delivery date) returns 204', async () => {
        const res = await clearDeliveryDate();
        expect(res.status(), 'PUT with date=null should return 204 No Content').toBe(204);
    });

    test('@api @cart @location @shipping SS02 - after PUT date=null, cart delivery_data.date is null', async () => {
        // Este caso se vuelve autosuficiente: limpia la fecha antes de validar
        // para no depender de SS01 ni de como haya quedado el carrito en QA.
        const clearRes = await clearDeliveryDate();
        expect(clearRes.status(), 'PUT with date=null should return 204 before validating the cart').toBe(204);

        // El GET puede tardar un poco en reflejar el cambio; esperamos hasta que
        // el contrato del carrito confirme que la fecha quedo en null.
        let cart;
        await expect.poll(async () => {
            const cartRes = await sharedPage.request.get('/api/shopping-cart');
            expect(cartRes.status()).toBe(200);
            cart = await cartRes.json();
            return cart.delivery_data?.date ?? null;
        }, {
            message: 'delivery_data.date should be null after clearing',
            timeout: 15000,
            intervals: [500, 500, 1000, 1000, 1500, 1500, 2000, 2000, 3000, 3000],
        }).toBeNull();

        expect(cart, 'Cart should have "delivery_data"').toHaveProperty('delivery_data');
        expect(
            cart.delivery_data.date,
            'delivery_data.date should be null after clearing'
        ).toBeNull();
    });

    test('@api @cart @location @shipping SS03 - PUT with a valid future date returns 204', async () => {
        // Use a date 7 days from now to avoid same-day scheduling restrictions
        const dateStr = buildFutureDate(7);
        const res = await setDeliveryDate(dateStr);
        expect(res.status(), `PUT with date "${dateStr}" should return 204`).toBe(204);
    });

    test('@api @cart @location @shipping SS04 - after PUT with future date, cart reflects the selected date', async () => {
        // Este caso no depende de SS03: fija su propia fecha antes de validar.
        const dateStr = buildFutureDate(8);
        const setRes = await setDeliveryDate(dateStr);
        expect(setRes.status(), `PUT with date "${dateStr}" should return 204 before validating the cart`).toBe(204);

        // Poll the cart up to ~3 s — the PUT write may not be instantly visible
        // on a subsequent GET due to server-side async processing.
        let cart;
        await expect.poll(async () => {
            const cartRes = await sharedPage.request.get('/api/shopping-cart');
            expect(cartRes.status()).toBe(200);
            cart = await cartRes.json();
            return cart.delivery_data?.date || null;
        }, {
            message: 'delivery_data.date should be non-null after PUT with a valid date',
            timeout: 15000,
            intervals: [500, 500, 1000, 1000, 1500, 1500, 2000, 2000, 3000, 3000],
        }).toBe(dateStr);

        expect(cart, 'Cart should have "delivery_data"').toHaveProperty('delivery_data');
        expect(
            typeof cart.delivery_data.date,
            'delivery_data.date should be a string'
        ).toBe('string');
        expect(cart.delivery_data.date, 'delivery_data.date should match the selected future date').toBe(dateStr);
    });

    test('@api @cart @location @shipping SS05 - PUT without location body returns 4xx', async () => {
        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: null },
        });
        expect(
            res.status(),
            'PUT without location should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
        expect(res.status()).toBeLessThan(500);
    });

    test('@api @cart @location @shipping SS06 - cleanup: clear delivery date back to null', async () => {
        const res = await sharedPage.request.put('/api/shopping-cart/shipping', {
            data: { date: null, location: { storeId, cityId } },
        });
        expect(res.status(), 'Final cleanup PUT should return 204').toBe(204);
    });

});
