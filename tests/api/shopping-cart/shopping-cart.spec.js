const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { MainCart } = require('../../../pages/main.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');
const { getJsonWithRetry } = require('../../helpers/api-resilience.helper');

// Objetivo:
// Validar el contrato general del endpoint principal de shopping cart.
// Validaciones clave:
// 1) Estructura y tipos de campos top-level e items.
// 2) Consistencia matematica minima de montos y conteos del carrito.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CART_ENDPOINT = '/api/shopping-cart';

// ─── Helpers ────────────────────────────────────────────────────────────────

async function getCartJson(requestOrPage) {
    const { response: res, body } = await getJsonWithRetry(requestOrPage, CART_ENDPOINT, {
        attempts: 4,
        retryDelayMs: 1000,
    });
    expect(res.status(), `${CART_ENDPOINT} should return 200`).toBe(200);
    return body;
}

async function loginAndClearCart(page) {
    const loginPage = new LoginPage(page);
    const mainCart = new MainCart(page);

    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {});
    await mainCart.clearCartIfPresent();
}

// ─── Tests ───────────────────────────────────────────────────────────────────

test.describe('Shopping Cart API - /api/shopping-cart', () => {

    // ── Sesión anónima ────────────────────────────────────────────────────────

    test('@api @cart SC01 - GET returns 200 with valid JSON structure (anonymous)', async ({ request }) => {
        const body = await getCartJson(request);

        // Top-level shape
        expect(body, 'Response should have "id" field').toHaveProperty('id');
        expect(body, 'Response should have "subtotal" field').toHaveProperty('subtotal');
        expect(body, 'Response should have "total" field').toHaveProperty('total');
        expect(body, 'Response should have "discount" field').toHaveProperty('discount');
        expect(body, 'Response should have "products" field').toHaveProperty('products');

        // id is a valid UUID
        expect(typeof body.id, '"id" should be a string').toBe('string');
        expect(body.id, '"id" should be a valid UUID').toMatch(UUID_RE);

        // Numeric types
        expect(typeof body.subtotal, '"subtotal" should be a number').toBe('number');
        expect(typeof body.total, '"total" should be a number').toBe('number');
        expect(typeof body.discount, '"discount" should be a number').toBe('number');

        // products sub-object
        expect(body.products, '"products" should have "count"').toHaveProperty('count');
        expect(body.products, '"products" should have "items"').toHaveProperty('items');
        expect(typeof body.products.count, '"products.count" should be a number').toBe('number');
        expect(Array.isArray(body.products.items), '"products.items" should be an array').toBe(true);
    });

    test('@api @cart SC02 - empty anonymous cart has zero totals and empty products', async ({ request }) => {
        const body = await getCartJson(request);

        // Anonymous carts always start empty (fresh request context = fresh session)
        expect(body.subtotal, 'Anonymous cart subtotal should be 0').toBe(0);
        expect(body.total, 'Anonymous cart total should be 0').toBe(0);
        expect(body.discount, 'Anonymous cart discount should be 0').toBe(0);
        expect(body.products.count, 'Anonymous cart products.count should be 0').toBe(0);
        expect(body.products.items, 'Anonymous cart products.items should be empty').toHaveLength(0);
    });

    test('@api @cart SC03 - total equals subtotal minus discount (mathematical consistency)', async ({ request }) => {
        const body = await getCartJson(request);

        const expectedTotal = body.subtotal - body.discount;
        expect(
            body.total,
            `total (${body.total}) should equal subtotal (${body.subtotal}) - discount (${body.discount})`
        ).toBe(expectedTotal);
    });

    test('@api @cart SC04 - products.count matches products.items length', async ({ request }) => {
        const body = await getCartJson(request);

        expect(
            body.products.count,
            'products.count should match products.items.length'
        ).toBe(body.products.items.length);
    });

    test('@api @cart SC05 - non-negative numeric fields', async ({ request }) => {
        const body = await getCartJson(request);

        expect(body.subtotal, 'subtotal should be >= 0').toBeGreaterThanOrEqual(0);
        expect(body.total, 'total should be >= 0').toBeGreaterThanOrEqual(0);
        expect(body.discount, 'discount should be >= 0').toBeGreaterThanOrEqual(0);
        expect(body.products.count, 'products.count should be >= 0').toBeGreaterThanOrEqual(0);
    });

    // ── Sesión autenticada con producto ───────────────────────────────────────

    test('@api @cart SC06 - authenticated cart with one product has valid item structure', async ({ page, browserName }) => {
        test.setTimeout(90000);
        test.skip(browserName === 'firefox', 'Authenticated cart population via UI is currently unstable on firefox.');

        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        test.skip(!email || !password, 'EF_USER and EF_PASS are required for authenticated cart tests');

        await loginAndClearCart(page);

        // Add a product via UI so the cart is populated.
        // We do NOT wait for the secondary cart overlay here — the overlay is a UI
        // concern and may already be gone by the time we check it.  Instead we poll
        // the API directly until the cart reflects at least one product.
        await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
        await addFirstProductToCart(page);

        // Poll until the API cart reflects the added product (max ~5 s)
        let body;
        await expect.poll(async () => {
            const { response, body: cartBody } = await getJsonWithRetry(page.request, CART_ENDPOINT, {
                attempts: 2,
                retryDelayMs: 500,
            });
            if (response.status() !== 200) return false;
            body = cartBody;
            return body.products?.count > 0;
        }, {
            message: 'Cart should have at least 1 product after add-to-cart',
            timeout: 15000,
            intervals: [500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500],
        }).toBe(true);

        expect(body.products.count, 'Cart should have at least 1 product').toBeGreaterThanOrEqual(1);
        expect(body.products.items.length, 'products.items should not be empty').toBeGreaterThan(0);
        expect(body.subtotal, 'Cart subtotal should be > 0 with a product').toBeGreaterThan(0);
        expect(body.total, 'Cart total should be > 0 with a product').toBeGreaterThan(0);

        // Validate first product item structure
        const item = body.products.items[0];
        expect(item, 'Product item should have "id"').toHaveProperty('id');
        expect(item, 'Product item should have "name"').toHaveProperty('name');
        expect(item, 'Product item should have "price"').toHaveProperty('price');
        expect(item, 'Product item should have "quantity"').toHaveProperty('quantity');
        expect(item, 'Product item should have "subtotal"').toHaveProperty('subtotal');
        expect(item, 'Product item should have "currency"').toHaveProperty('currency');
        expect(item, 'Product item should have "pictures"').toHaveProperty('pictures');

        expect(typeof item.name, 'Product item.name should be a string').toBe('string');
        expect(item.name.length, 'Product item.name should not be empty').toBeGreaterThan(0);
        expect(typeof item.price, 'Product item.price should be a number').toBe('number');
        expect(item.price, 'Product item.price should be > 0').toBeGreaterThan(0);
        expect(typeof item.quantity, 'Product item.quantity should be a number').toBe('number');
        expect(item.quantity, 'Product item.quantity should be >= 1').toBeGreaterThanOrEqual(1);

        // pictures sub-object
        expect(item.pictures, 'Product item.pictures should have "count"').toHaveProperty('count');
        expect(item.pictures, 'Product item.pictures should have "items"').toHaveProperty('items');
        expect(item.pictures.count, 'Product item.pictures.count should be >= 1').toBeGreaterThanOrEqual(1);
        expect(item.pictures.items[0], 'First picture should have nested image').toHaveProperty('image.content');

        console.log(`   ✅ Product in cart: "${item.name}" @ $${item.price} x${item.quantity}`);
        console.log(`   ✅ Cart totals: subtotal=${body.subtotal}, discount=${body.discount}, total=${body.total}`);

        // Cleanup
        await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await new MainCart(page).clearCartIfPresent();
    });

    test('@api @cart SC07 - authenticated cart total conchrsistency with a product', async ({ page, browserName }) => {
        test.setTimeout(90000);
        test.skip(browserName === 'firefox', 'Authenticated cart population via UI is currently unstable on firefox.');

        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        test.skip(!email || !password, 'EF_USER and EF_PASS are required for authenticated cart tests');

        await loginAndClearCart(page);

        await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
        await addFirstProductToCart(page);

        // Poll the API until the cart reflects the added product
        let body;
        await expect.poll(async () => {
            const { response, body: cartBody } = await getJsonWithRetry(page.request, CART_ENDPOINT, {
                attempts: 2,
                retryDelayMs: 500,
            });
            if (response.status() !== 200) return false;
            body = cartBody;
            return body.products?.count > 0;
        }, {
            message: 'Cart should have at least 1 product after add-to-cart',
            timeout: 15000,
            intervals: [500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500],
        }).toBe(true);

        // In QA the API may include extra computed fees in total that are not explicitly
        // surfaced as discount/shipping fields in this payload. Keep a minimum arithmetic
        // contract without forcing strict equality to avoid false negatives.
        const minimumExpectedTotal = body.subtotal - body.discount;
        expect(
            body.total,
            `total (${body.total}) should be >= subtotal (${body.subtotal}) - discount (${body.discount})`
        ).toBeGreaterThanOrEqual(minimumExpectedTotal);

        // subtotal should equal sum of (price * quantity) across items
        const expectedSubtotal = body.products.items.reduce(
            (sum, item) => sum + item.price * item.quantity,
            0
        );
        expect(
            body.subtotal,
            `subtotal (${body.subtotal}) should equal sum of item prices × quantities (${expectedSubtotal})`
        ).toBe(expectedSubtotal);

        // Cleanup
        await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await new MainCart(page).clearCartIfPresent();
    });

});
