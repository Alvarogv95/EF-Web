const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { catalogPath } = require('../../../helpers/routes.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');
const {
    clearCartProductsByApi,
    resolveCartLocation,
    seedCartWithProducts,
} = require('../../helpers/cart-api.helper');

// Objetivo:
// Validar el flujo de multi product cart en smoke para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const CART_UI_LOCK_TIMEOUT_MS = 300000;
// IDs internos del API para SKU 001 y SKU 2464 en Monterrey.
const MULTI_PRODUCT_IDS = [3, 3094];

let cartUiSuiteLock = null;
let cartLocation = null;

async function openMainCart(page) {
    for (let attempt = 0; attempt < 3; attempt++) {
        await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});

        try {
            await expect(page).toHaveURL(/\/shoppingcart/, { timeout: 7000 });
            await expect(page.getByText(/^Carrito$/).first(), 'Main cart title should be visible after navigation').toBeVisible({ timeout: 7000 });
            return;
        } catch {
            await page.waitForTimeout(500);
        }
    }

    throw new Error(`Could not open shopping cart view after retries. Current URL: ${page.url()}`);
}

async function seedTwoProductsAndOpenCart(page) {
    // Sembramos productos conocidos por API para que este spec valide el
    // contrato del carrito multi-producto sin depender del PDP/selector de fecha.
    await seedCartWithProducts(page, {
        ...cartLocation,
        productIds: MULTI_PRODUCT_IDS,
    });
    await openMainCart(page);
}

test.describe('Multi-product Cart', () => {
    test.describe.configure({ timeout: CART_UI_LOCK_TIMEOUT_MS, mode: 'serial' });

    test.beforeEach(async ({ page, browserName }, testInfo) => {
        testInfo.skip(browserName === 'firefox', 'Multi-product cart smoke is currently unstable on firefox (browser/context closes during PDP/cart transitions).');

        // Este spec agrega dos productos mediante el flujo visual del catálogo/PDP.
        // El lock evita competir con otros specs de carrito que resuelven fecha y
        // abren el carrito secundario al mismo tiempo en suite completa.
        cartUiSuiteLock = await acquireSuiteLock('shopping-cart-ui-flow', {
            timeoutMs: CART_UI_LOCK_TIMEOUT_MS,
        });

        cartLocation = await resolveCartLocation(page, page.context(), { cityPath: catalogPath });
        await clearCartProductsByApi(page, cartLocation).catch(() => {});
    });

    test.afterEach(async ({ page }) => {
        if (cartLocation) {
            await clearCartProductsByApi(page, cartLocation).catch(() => {});
        }
        await releaseSuiteLock(cartUiSuiteLock);
        cartUiSuiteLock = null;
        cartLocation = null;
    });

    // Spec 1: Agrega 2 productos distintos desde el catálogo, navega al carrito
    // y valida que ambos aparezcan como filas independientes con nombre, imagen,
    // precio y controles de cantidad visibles.
    test('@smoke @cart @catalog should display two different products in the main cart', async ({ page }) => {
        test.setTimeout(CART_UI_LOCK_TIMEOUT_MS);
        const mainCart = new MainCart(page);

        await test.step('prepare cart with two products by API', async () => {
            await seedTwoProductsAndOpenCart(page);
            console.log('   ✅ Cart prepared with two known products');
        });

        await test.step('navigate to main cart and validate 2 product rows', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');
            await expect
                .poll(() => cartItems.count(), {
                    message: 'Cart should render exactly 2 product rows after adding two products',
                    timeout: 15000,
                })
                .toBe(2);

            const itemCount = await cartItems.count();
            expect(itemCount, 'Cart should have exactly 2 product rows').toBe(2);
            console.log(`   ✅ Cart has ${itemCount} product rows`);
        });

        await test.step('validate each product has name, image and price', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');

            for (let i = 0; i < 2; i++) {
                const item = cartItems.nth(i);
                const name = item.locator('p').first();
                const image = item.locator('img').first();
                const amount = item.locator('.currency__container').first();
                const spinner = item.locator('input[inputmode="numeric"]');

                await expect(name, `Product ${i + 1} name should be visible`).toBeVisible();
                await expect(name, `Product ${i + 1} name should not be empty`).not.toBeEmpty();
                await expect(image, `Product ${i + 1} image should be visible`).toBeVisible();
                await expect(amount, `Product ${i + 1} price should be visible`).toBeVisible();
                await expect(spinner, `Product ${i + 1} quantity spinner should be visible`).toBeVisible();

                const productName = await name.textContent();
                console.log(`   ✅ Product ${i + 1}: "${productName?.trim()}"`);
            }
        });

        await test.step('validate order summary reflects both products', async () => {
            await mainCart.validateOrderSummaryInfo();

            const subtotal = Number(await mainCart.getCartSubtotal());
            const total = Number(await mainCart.getCartTotal());

            expect(subtotal, 'Subtotal should be greater than 0').toBeGreaterThan(0);
            expect(total, 'Total should be greater than 0').toBeGreaterThan(0);
            expect(total, 'Total should be >= subtotal').toBeGreaterThanOrEqual(subtotal);
            console.log(`   ✅ Subtotal: $${subtotal}, Total: $${total}`);
        });

        await test.step('cleanup: remove all products', async () => {
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            await mainCart.clearCartIfPresent().catch((error) => {
                console.log(`   ⚠️ Cleanup warning: ${error.message}`);
            });
            console.log('   ✅ Cleanup step completed');
        });
    });

    // Spec 2: Agrega 2 productos, valida que la suma de los precios unitarios
    // individuales coincida con el subtotal del resumen de pedido.
    test('@smoke @cart @catalog subtotal should equal sum of individual product prices', async ({ page }) => {
        test.setTimeout(CART_UI_LOCK_TIMEOUT_MS);
        const mainCart = new MainCart(page);

        await test.step('prepare cart with two products by API', async () => {
            await seedTwoProductsAndOpenCart(page);
        });

        await test.step('sum individual prices and compare with subtotal', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');
            await expect
                .poll(() => cartItems.count(), {
                    message: 'Cart should have exactly 2 products before summing prices',
                    timeout: 15000,
                })
                .toBe(2);
            const itemCount = await cartItems.count();

            let expectedSubtotal = 0;
            for (let i = 0; i < itemCount; i++) {
                const item = cartItems.nth(i);
                const amountLocator = item.locator('.currency__container').first();
                const integerParts = amountLocator.locator('.currency__integer');
                const quantityInput = item.locator('input[inputmode="numeric"]').first();
                await expect(integerParts.first(), `Product ${i + 1} price should be visible`).toBeVisible({ timeout: 10000 });
                await expect(quantityInput, `Product ${i + 1} quantity should be visible`).toBeVisible({ timeout: 10000 });

                const parts = await integerParts.allTextContents();
                const price = Number(parts.join('').replace(/\s+/g, ''));
                const quantity = Number(await quantityInput.inputValue());

                // El resumen calcula subtotal por precio unitario x cantidad.
                // Si el producto ya existe en carrito, agregarlo de nuevo incrementa su cantidad
                // en vez de crear otra fila; por eso la validacion debe incluir quantity.
                expectedSubtotal += price * quantity;
                console.log(`   Product ${i + 1} price: $${price}, qty=${quantity}`);
            }

            const subtotal = Number(await mainCart.getCartSubtotal());
            console.log(`   Expected subtotal: $${expectedSubtotal}, Subtotal: $${subtotal}`);
            expect(subtotal, 'Subtotal should equal unit price times quantity for all products').toBe(expectedSubtotal);
        });

        await test.step('cleanup', async () => {
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            await mainCart.clearCartIfPresent().catch((error) => {
                console.log(`   ⚠️ Cleanup warning: ${error.message}`);
            });
        });
    });

    // Spec 3: Agrega 2 productos, elimina uno y valida que el carrito
    // se actualice correctamente mostrando solo 1 producto con su precio
    // reflejado en el subtotal.
    test('@smoke @cart @catalog removing one product should update cart correctly', async ({ page }) => {
        test.setTimeout(CART_UI_LOCK_TIMEOUT_MS);
        const mainCart = new MainCart(page);

        await test.step('prepare cart with two products by API', async () => {
            await seedTwoProductsAndOpenCart(page);
        });

        await test.step('verify 2 products then delete one', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');
            await expect(cartItems).toHaveCount(2, { timeout: 10000 });
            console.log('   ✅ Cart has 2 products');

            await mainCart.deleteProduct();
            await page.waitForTimeout(1000);
        });

        await test.step('validate cart now shows 1 product with correct totals', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');
            await expect(cartItems).toHaveCount(1, { timeout: 15000 });
            console.log('   ✅ Cart now has 1 product');

            // El precio del producto restante debe coincidir con el subtotal
            const remainingPrice = await mainCart.getCartProductAmount();
            const subtotal = await mainCart.getCartSubtotal();
            expect(subtotal, 'Subtotal should match remaining product price').toBe(remainingPrice);
            console.log(`   ✅ Remaining product price: $${remainingPrice}, Subtotal: $${subtotal}`);
        });

        await test.step('cleanup', async () => {
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            await mainCart.clearCartIfPresent().catch((error) => {
                console.log(`   ⚠️ Cleanup warning: ${error.message}`);
            });
        });
    });

});
