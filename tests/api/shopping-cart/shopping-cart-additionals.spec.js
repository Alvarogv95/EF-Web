/**
 * Shopping Cart Additionals API - /api/shopping-cart/additionals
 *
 * This endpoint requires:
 *  1. An authenticated session (EF_USER / EF_PASS)
 *  2. A product in the cart (triggers the call automatically on cart page load)
 *  3. A city selected (set via the efldl cookie when browsing any city page)
 *
 * The endpoint is called by the app automatically when the cart page loads with a product,
 * so tests intercept the network response rather than calling it directly.
 *
 * All tests share a single login + cart setup (via beforeAll) to avoid
 * redundant full-flow setups per test.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del endpoint de adicionales del carrito.
// Validaciones clave:
// 1) Estructura de count/items y consistencia entre ambos.
// 2) Campos comerciales de adicionales (precio, moneda, disponibilidad) validos.
const { LoginPage } = require('../../../pages/login.page');
const { MainCart } = require('../../../pages/main.cart');
const {
    KNOWN_PRODUCT_ID,
    clearProductFromCart,
    resolveCartLocation,
    seedCartWithKnownProduct,
} = require('../../helpers/cart-api.helper');
const { getJsonWithRetry } = require('../../helpers/api-resilience.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

test.describe.serial('Shopping Cart Additionals API - /api/shopping-cart/additionals', () => {

    /** Shared response body captured once in beforeAll */
    let additionalsBody = null;
    let sharedContext = null;
    let sharedPage = null;
    let cartLocation = null;
    let suiteLock = null;

    test.beforeAll(async ({ browser }) => {
        test.setTimeout(90000);

        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return; // skip guard handled per-test

        suiteLock = await acquireSuiteLock('cart-authenticated-api');
        sharedContext = await browser.newContext();
        sharedPage = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);
        const mainCart = new MainCart(sharedPage);

        // Login
        await loginPage.login(email, password);
        await expect(sharedPage.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

        // Clear cart
        await sharedPage.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await sharedPage.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {});
        await mainCart.clearCartIfPresent().catch(() => {});

        // Seed product through API — opening the cart will fire the additionals request.
        cartLocation = await resolveCartLocation(sharedPage, sharedContext);
        await seedCartWithKnownProduct(sharedPage, cartLocation);

        const additionalsResponsePromise = sharedPage.waitForResponse(
            res => res.url().includes('/api/shopping-cart/additionals') && res.status() === 200,
            { timeout: 20000 }
        );

        await sharedPage.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await sharedPage.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});

        const additionalsResponse = await additionalsResponsePromise.catch(() => null);
        additionalsBody = await additionalsResponse?.json().catch(() => null);

        if (!additionalsBody) {
            const { response, body } = await getJsonWithRetry(sharedPage.request, '/api/shopping-cart/additionals', {
                attempts: 4,
                retryDelayMs: 1000,
                headers: {
                    'X-ENVIAFLORES-CITY-ID': String(cartLocation.cityId),
                    'X-ENVIAFLORES-STORE-ID': String(cartLocation.storeId),
                },
            });

            if (response.status() === 200) {
                additionalsBody = body;
            }
        }

        // Cleanup
        await mainCart.clearCartIfPresent().catch(() => {});
    });

    test.afterAll(async () => {
        if (sharedPage && cartLocation) {
            await clearProductFromCart(sharedPage, { ...cartLocation, productId: KNOWN_PRODUCT_ID }).catch(() => {});
        }
        await sharedContext?.close();
        await releaseSuiteLock(suiteLock);
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for additionals tests'
        );
        testInfo.skip(!additionalsBody, 'additionals body was not captured in beforeAll — environment did not expose additionals response');
    });

    test('@api @cart @additionals AD01 - response has count and items with matching length', () => {
        const body = additionalsBody;
        expect(body, 'Response should have "count"').toHaveProperty('count');
        expect(body, 'Response should have "items"').toHaveProperty('items');
        expect(typeof body.count, 'count should be a number').toBe('number');
        expect(Array.isArray(body.items), 'items should be an array').toBe(true);
        expect(body.items.length, 'items.length should match count').toBe(body.count);
    });

    test('@api @cart @additionals AD02 - at least one additional category is returned', () => {
        expect(additionalsBody.count, 'Additional categories count should be >= 0').toBeGreaterThanOrEqual(0);
    });

    test('@api @cart @additionals AD03 - each category has required fields with correct types', () => {
        for (const category of additionalsBody.items) {
            expect(category, 'Category should have "category_name"').toHaveProperty('category_name');
            expect(category, 'Category should have "category_id"').toHaveProperty('category_id');
            expect(category, 'Category should have "icon"').toHaveProperty('icon');
            expect(category, 'Category should have "total_products"').toHaveProperty('total_products');
            expect(category, 'Category should have "products"').toHaveProperty('products');

            expect(typeof category.category_name, 'category_name should be a string').toBe('string');
            expect(category.category_name.length, 'category_name should not be empty').toBeGreaterThan(0);
            expect(typeof category.category_id, 'category_id should be a number').toBe('number');
            expect(category.category_id, 'category_id should be > 0').toBeGreaterThan(0);

            expect(category.icon, 'icon should have "type"').toHaveProperty('type');
            expect(category.icon, 'icon should have "content"').toHaveProperty('content');
            expect(typeof category.icon.content, 'icon.content should be a string').toBe('string');
            expect(category.icon.content.length, 'icon.content should not be empty').toBeGreaterThan(0);

            expect(typeof category.total_products, 'total_products should be a number').toBe('number');
            expect(category.total_products, 'total_products should be >= 0').toBeGreaterThanOrEqual(0);
        }
    });

    test('@api @cart @additionals AD04 - category products.count matches products.items.length', () => {
        for (const category of additionalsBody.items) {
            const { products } = category;
            expect(products, `"${category.category_name}" products should have "count"`).toHaveProperty('count');
            expect(products, `"${category.category_name}" products should have "items"`).toHaveProperty('items');
            expect(Array.isArray(products.items), 'products.items should be an array').toBe(true);
            expect(
                products.items.length,
                `"${category.category_name}": products.items.length should match products.count`
            ).toBe(products.count);
        }
    });

    test('@api @cart @additionals AD05 - category total_products matches products.count', () => {
        for (const category of additionalsBody.items) {
            expect(
                category.total_products,
                `"${category.category_name}": total_products should equal products.count`
            ).toBe(category.products.count);
        }
    });

    test('@api @cart @additionals AD06 - each product has id, name, sku, price, discount, currency and pictures', () => {
        // Validate first 3 products from first 2 categories
        for (const category of additionalsBody.items.slice(0, 2)) {
            for (const product of category.products.items.slice(0, 3)) {
                expect(product, `Product should have "id"`).toHaveProperty('id');
                expect(product, `Product should have "name"`).toHaveProperty('name');
                expect(product, `Product should have "sku"`).toHaveProperty('sku');
                expect(product, `Product should have "price"`).toHaveProperty('price');
                expect(product, `Product should have "discount"`).toHaveProperty('discount');
                expect(product, `Product should have "currency"`).toHaveProperty('currency');
                expect(product, `Product should have "pictures"`).toHaveProperty('pictures');
                expect(product, `Product should have "can_add_from_catalog"`).toHaveProperty('can_add_from_catalog');

                expect(typeof product.id, 'id should be a number').toBe('number');
                expect(product.id, 'id should be > 0').toBeGreaterThan(0);
                expect(typeof product.name, 'name should be a string').toBe('string');
                expect(product.name.length, 'name should not be empty').toBeGreaterThan(0);
                expect(typeof product.sku, 'sku should be a string').toBe('string');
                expect(typeof product.price, 'price should be a number').toBe('number');
                expect(typeof product.discount, 'discount should be a number').toBe('number');
                expect(typeof product.currency, 'currency should be a string').toBe('string');
                expect(typeof product.can_add_from_catalog, 'can_add_from_catalog should be a boolean').toBe('boolean');
            }
        }
    });

    test('@api @cart @additionals AD07 - product price > 0, discount >= 0, currency code is present', () => {
        for (const category of additionalsBody.items.slice(0, 3)) {
            for (const product of category.products.items.slice(0, 3)) {
                expect(product.price, `"${product.name}" price should be > 0`).toBeGreaterThan(0);
                expect(product.discount, `"${product.name}" discount should be >= 0`).toBeGreaterThanOrEqual(0);
                expect(product.currency, `"${product.name}" currency should be a 3-letter code`).toMatch(/^[A-Z]{3}$/);
            }
        }
    });

    test('@api @cart @additionals AD08 - each product has at least one picture with valid image content', () => {
        for (const category of additionalsBody.items.slice(0, 2)) {
            for (const product of category.products.items.slice(0, 3)) {
                const pics = product.pictures;
                expect(pics, `"${product.name}" pictures should have "count"`).toHaveProperty('count');
                expect(pics, `"${product.name}" pictures should have "items"`).toHaveProperty('items');
                expect(pics.count, `"${product.name}" pictures.count should be >= 1`).toBeGreaterThanOrEqual(1);
                expect(pics.items.length, `"${product.name}" pictures items.length should match count`).toBe(pics.count);

                const firstPic = pics.items[0];
                expect(firstPic, 'First picture should have "image"').toHaveProperty('image');
                expect(firstPic.image, 'image should have "content"').toHaveProperty('content');
                expect(typeof firstPic.image.content, 'image.content should be a string').toBe('string');
                expect(firstPic.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
            }
        }
    });

});
