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
const { LoginPage } = require('../../../pages/login.page');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

test.describe.serial('Shopping Cart Additionals API - /api/shopping-cart/additionals', () => {

    /** Shared response body captured once in beforeAll */
    let additionalsBody = null;

    test.beforeAll(async ({ browser }) => {
        const email = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return; // skip guard handled per-test

        const context = await browser.newContext();
        const page = await context.newPage();

        const loginPage = new LoginPage(page);
        const mainCart = new MainCart(page);
        const secondaryCart = new SecondaryCart(page);

        // Login
        await loginPage.login(email, password);
        await expect(page.getByTestId('user-menu-activator')).toContainText(/hola/i, { timeout: 15000 });

        // Clear cart
        await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
        await mainCart.clearCartIfPresent().catch(() => {});

        // Register response listener BEFORE triggering the cart page load
        const captured = new Promise((resolve) => {
            context.on('response', async (res) => {
                if (res.url().includes('/api/shopping-cart/additionals') && res.status() === 200) {
                    const json = await res.json().catch(() => null);
                    if (json) {
                        additionalsBody = json;
                        resolve();
                    }
                }
            });
        });

        // Add product — going to cart will fire the additionals call
        await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
        await addFirstProductToCart(page);
        await secondaryCart.waitForSecondaryCart();
        await secondaryCart.goToCart();
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

        await Promise.race([captured, page.waitForTimeout(15000)]);

        // Cleanup
        await mainCart.clearCartIfPresent().catch(() => {});
        await context.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for additionals tests'
        );
        if (!additionalsBody) {
            throw new Error('additionals body was not captured in beforeAll — check setup logs');
        }
    });

    test('AD01 - response has count and items with matching length', () => {
        const body = additionalsBody;
        expect(body, 'Response should have "count"').toHaveProperty('count');
        expect(body, 'Response should have "items"').toHaveProperty('items');
        expect(typeof body.count, 'count should be a number').toBe('number');
        expect(Array.isArray(body.items), 'items should be an array').toBe(true);
        expect(body.items.length, 'items.length should match count').toBe(body.count);
    });

    test('AD02 - at least one additional category is returned', () => {
        expect(additionalsBody.count, 'At least one additional category should be available').toBeGreaterThan(0);
    });

    test('AD03 - each category has required fields with correct types', () => {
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
            expect(category.total_products, 'total_products should be > 0').toBeGreaterThan(0);
        }
    });

    test('AD04 - category products.count matches products.items.length', () => {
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

    test('AD05 - category total_products matches products.count', () => {
        for (const category of additionalsBody.items) {
            expect(
                category.total_products,
                `"${category.category_name}": total_products should equal products.count`
            ).toBe(category.products.count);
        }
    });

    test('AD06 - each product has id, name, sku, price, discount, currency and pictures', () => {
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

    test('AD07 - product price > 0, discount >= 0, currency is MXN', () => {
        for (const category of additionalsBody.items.slice(0, 3)) {
            for (const product of category.products.items.slice(0, 3)) {
                expect(product.price, `"${product.name}" price should be > 0`).toBeGreaterThan(0);
                expect(product.discount, `"${product.name}" discount should be >= 0`).toBeGreaterThanOrEqual(0);
                expect(product.currency, `"${product.name}" currency should be "MXN"`).toBe('MXN');
            }
        }
    });

    test('AD08 - each product has at least one picture with valid image content', () => {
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
