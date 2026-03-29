const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../pages/main.cart');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { addFirstProductToCart, addSecondProductToCart } = require('../../helpers/catalog.helpers');
const { catalogPath } = require('../../helpers/routes.helper');

test.describe('Multi-product Cart', () => {

    // Spec 1: Agrega 2 productos distintos desde el catálogo, navega al carrito
    // y valida que ambos aparezcan como filas independientes con nombre, imagen,
    // precio y controles de cantidad visibles.
    test('@smoke should display two different products in the main cart', async ({ page }) => {
        test.setTimeout(60000);
        const mainCart = new MainCart(page);
        const secondaryCart = new SecondaryCart(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step('add first product to cart', async () => {
            await addFirstProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            console.log('   ✅ First product added to cart');
        });

        await test.step('close secondary cart and add second product', async () => {
            // Cerrar el secondary cart haciendo clic fuera o presionando Escape
            await page.keyboard.press('Escape');
            await secondaryCart.validateSecondaryCartIsNotVisible().catch(async () => {
                // Si Escape no cerró, navegar de vuelta al catálogo
                await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
                await page.waitForLoadState('networkidle').catch(() => {});
            });

            await addSecondProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            console.log('   ✅ Second product added to cart');
        });

        await test.step('navigate to main cart and validate 2 product rows', async () => {
            await secondaryCart.goToCart();

            const cartItems = page.getByTestId('shopping-cart-item');
            await expect(cartItems.first(), 'First product row should be visible').toBeVisible({ timeout: 10000 });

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
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
            await mainCart.clearCartIfPresent();
            console.log('   ✅ Cart cleaned up');
        });
    });

    // Spec 2: Agrega 2 productos, valida que la suma de los precios unitarios
    // individuales coincida con el subtotal del resumen de pedido.
    test('@smoke subtotal should equal sum of individual product prices', async ({ page }) => {
        test.setTimeout(60000);
        const mainCart = new MainCart(page);
        const secondaryCart = new SecondaryCart(page);

        await test.step('add two products and navigate to cart', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});

            await addFirstProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            await page.keyboard.press('Escape');
            await secondaryCart.validateSecondaryCartIsNotVisible().catch(async () => {
                await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
                await page.waitForLoadState('networkidle').catch(() => {});
            });

            await addSecondProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            await secondaryCart.goToCart();
        });

        await test.step('sum individual prices and compare with subtotal', async () => {
            const cartItems = page.getByTestId('shopping-cart-item');
            const itemCount = await cartItems.count();
            expect(itemCount, 'Should have at least 2 products').toBeGreaterThanOrEqual(2);

            let priceSum = 0;
            for (let i = 0; i < itemCount; i++) {
                const amountLocator = cartItems.nth(i).locator('.currency__container').first();
                const integerParts = amountLocator.locator('.currency__integer');
                await expect(integerParts.first(), `Product ${i + 1} price should be visible`).toBeVisible({ timeout: 10000 });
                const parts = await integerParts.allTextContents();
                const price = Number(parts.join('').replace(/\s+/g, ''));
                priceSum += price;
                console.log(`   Product ${i + 1} price: $${price}`);
            }

            const subtotal = Number(await mainCart.getCartSubtotal());
            console.log(`   Sum of prices: $${priceSum}, Subtotal: $${subtotal}`);
            expect(subtotal, 'Subtotal should equal sum of individual prices').toBe(priceSum);
        });

        await test.step('cleanup', async () => {
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
            await mainCart.clearCartIfPresent();
        });
    });

    // Spec 3: Agrega 2 productos, elimina uno y valida que el carrito
    // se actualice correctamente mostrando solo 1 producto con su precio
    // reflejado en el subtotal.
    test('@smoke removing one product should update cart correctly', async ({ page }) => {
        test.setTimeout(60000);
        const mainCart = new MainCart(page);
        const secondaryCart = new SecondaryCart(page);

        await test.step('add two products and navigate to cart', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});

            await addFirstProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            await page.keyboard.press('Escape');
            await secondaryCart.validateSecondaryCartIsNotVisible().catch(async () => {
                await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
                await page.waitForLoadState('networkidle').catch(() => {});
            });

            await addSecondProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            await secondaryCart.goToCart();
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
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
            await mainCart.clearCartIfPresent();
        });
    });

});
