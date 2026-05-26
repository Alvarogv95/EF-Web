/**
 * Shopping Cart Mutations API
 *
 * Covers:
 *   POST   /api/shopping-cart/product  — add product to cart
 *   DELETE /api/shopping-cart/product  — remove product from cart
 *
 * Both endpoints return 204 No Content on success.
 * They require: authenticated session + city/store context (efldl cookie).
 *
 * NOTE: GET /api/customer/orders is a server-side-rendered (SSR) route;
 * it intentionally returns 500 when called client-side and is therefore
 * not testable via API — it is documented in CO01 below.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar mutaciones del carrito por API (agregar/actualizar/eliminar).
// Validaciones clave:
// 1) Efecto esperado de cada mutacion sobre el estado del carrito.
// 2) Consistencia de conteos, items y montos tras las operaciones.
const { LoginPage } = require('../../../pages/login.page');
const { MainCart } = require('../../../pages/main.cart');
const { getJsonWithRetry, requestWithRetry } = require('../../helpers/api-resilience.helper');

// ---------------------------------------------------------------------------
// Shared context (set up once in beforeAll)
// ---------------------------------------------------------------------------
let sharedPage = null;
let sharedContext = null;
let storeId = 1;
let cityId = 15696; // Monterrey fallback
const KNOWN_PRODUCT_ID = 3; // "Clásico Amor con 12 Rosas Rojas" — stable test product

async function getCartBody(page) {
    const { response: res, body } = await getJsonWithRetry(page.request, '/api/shopping-cart', {
        attempts: 4,
        retryDelayMs: 1000,
    });
    expect(res.status()).toBe(200);
    return body;
}

async function addProductPayload() {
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

test.describe.serial('Shopping Cart Mutations API', () => {

    test.beforeAll(async ({ browser }) => {
        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        sharedContext = await browser.newContext();
        sharedPage = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);
        await loginPage.login(email, password);
        await expect(sharedPage.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

        // Navigate to a city page to populate the efldl cookie
        await sharedPage.goto('/florerias-nuevo-leon/monterrey', { waitUntil: 'domcontentloaded' });
        await sharedPage.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {});

        // Parse storeId / cityId from efldl cookie
        const cookies = await sharedContext.cookies();
        const efldl = cookies.find(c => c.name === 'efldl');
        if (efldl) {
            try {
                const parsed = JSON.parse(decodeURIComponent(efldl.value));
                storeId = parsed.store?.id ?? storeId;
                cityId = parsed.city?.id ?? cityId;
            } catch (_) {}
        }

        // Ensure cart is empty before the suite starts
        await sharedPage.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        const mainCart = new MainCart(sharedPage);
        await mainCart.clearCartIfPresent().catch(() => {});
    });

    test.afterAll(async () => {
        if (sharedPage) {
            const mainCart = new MainCart(sharedPage);
            await mainCart.clearCartIfPresent().catch(() => {});
        }
        await sharedContext?.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for cart mutation tests'
        );
    });

    // -------------------------------------------------------------------------
    // POST /api/shopping-cart/product
    // -------------------------------------------------------------------------

    test('@api @cart CP01 - POST with valid product returns 204', async () => {
        const payload = await addProductPayload();
        const res = await requestWithRetry(sharedPage.request, 'post', '/api/shopping-cart/product', {
            attempts: 3,
            retryDelayMs: 1000,
            data: payload,
        });
        expect(res.status(), 'Adding a valid product should return 204 No Content').toBe(204);
    });

    test('@api @cart CP02 - after POST the product appears in GET /api/shopping-cart', async () => {
        // CP01 already added the product — verify it's in the cart
        const cart = await getCartBody(sharedPage);

        expect(cart.products.count, 'Cart should have 1 product after POST').toBeGreaterThanOrEqual(1);

        const added = cart.products.items.find(i => i.id === KNOWN_PRODUCT_ID);
        expect(added, `Product id ${KNOWN_PRODUCT_ID} should be in cart items`).toBeDefined();
        expect(added.quantity, 'Product quantity should be >= 1').toBeGreaterThanOrEqual(1);
        expect(added.price, 'Product price should be > 0').toBeGreaterThan(0);
        expect(cart.subtotal, 'Cart subtotal should be > 0 after adding a product').toBeGreaterThan(0);
    });

    test('@api @cart CP03 - POST without auth is allowed (anonymous cart returns 204)', async ({ request }) => {
        /**
         * Anonymous users can add products to cart before logging in —
         * a common e-commerce UX pattern. The cart is tracked via session cookie.
         */
        const payload = await addProductPayload();
        const res = await request.post('/api/shopping-cart/product', { data: payload });
        expect(
            res.status(),
            'Anonymous POST to shopping-cart/product should return 204'
        ).toBe(204);
    });

    test('@api @cart CP04 - POST with empty product array returns 4xx', async () => {
        const res = await sharedPage.request.post('/api/shopping-cart/product', {
            data: { product: [], storeId, cityId, shipping: { date: null, schedule: '', valid_until: '' }, fbp: '' },
        });
        expect(
            res.status(),
            'POST with empty product array should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
    });

    // -------------------------------------------------------------------------
    // DELETE /api/shopping-cart/product
    // -------------------------------------------------------------------------

    test('@api @cart CD01 - DELETE /product/:id with product in cart returns 204', async () => {
        // Ensure product is in the cart (CP01 may have already added it)
        const cartBefore = await getCartBody(sharedPage);
        if (cartBefore.products.count === 0) {
            const payload = await addProductPayload();
            await requestWithRetry(sharedPage.request, 'post', '/api/shopping-cart/product', {
                attempts: 3,
                retryDelayMs: 1000,
                data: payload,
            });
        }

        // DELETE uses the product id in the URL path
        const res = await sharedPage.request.delete(`/api/shopping-cart/product/${KNOWN_PRODUCT_ID}`, {
            data: { location: { storeId, cityId } },
        });
        expect(res.status(), 'DELETE /product/:id should return 204 No Content').toBe(204);
    });

    test('@api @cart CD02 - after DELETE cart is empty', async () => {
        await expect
            .poll(async () => {
                const cart = await getCartBody(sharedPage);
                return {
                    count: cart.products?.count ?? -1,
                    itemsLength: cart.products?.items?.length ?? -1,
                    subtotal: cart.subtotal ?? -1,
                    total: cart.total ?? -1,
                };
            }, {
                timeout: 15000,
                intervals: [1000, 1000, 1500, 1500, 2000, 2000, 3000, 3000],
                message: 'Cart should eventually become empty after DELETE propagation',
            })
            .toEqual({ count: 0, itemsLength: 0, subtotal: 0, total: 0 });
    });

    test('@api @cart CD03 - DELETE is idempotent: non-existent product id returns 204', async () => {
        /**
         * DELETE is idempotent per HTTP spec — deleting an ID that doesn't
         * exist in the cart still returns 204 No Content (no error thrown).
         */
        const res = await sharedPage.request.delete('/api/shopping-cart/product/999999', {
            data: { location: { storeId, cityId } },
        });
        expect(
            res.status(),
            'DELETE with a non-existent product id should be idempotent (204)'
        ).toBe(204);
    });

    // -------------------------------------------------------------------------
    // GET /api/customer/orders — SSR-only endpoint
    // -------------------------------------------------------------------------

    test('@api @cart CO01 - GET /api/customer/orders is SSR-only and should not return 200 client-side', async ({ request }) => {
        /**
         * This endpoint is rendered server-side by Nuxt and is not intended
         * to be called directly from the client. Verifying it returns 500
         * (not 200) ensures no accidental client-side exposure regression.
         */
        const res = await request.get('/api/customer/orders');
        expect(res.status(), '/api/customer/orders should not be callable client-side').toBeGreaterThanOrEqual(400);
    });

});
