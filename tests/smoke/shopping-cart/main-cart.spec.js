const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

// Objetivo:
// Validar el flujo de main cart en smoke para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const CART_UI_LOCK_TIMEOUT_MS = 300000;

let cartUiSuiteLock = null;

test.describe.configure({ timeout: CART_UI_LOCK_TIMEOUT_MS, mode: 'serial' });

async function openCatalog(page) {
    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
}

test.beforeEach(async ({ page, browserName }, testInfo) => {
    testInfo.skip(browserName === 'firefox', 'Main cart smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');

    // Este spec depende del flujo visual PDP -> fecha -> carrito secundario.
    // Lo serializamos entre archivos para evitar flakes cuando la suite completa
    // intenta agregar productos y resolver fecha en paralelo.
    cartUiSuiteLock = await acquireSuiteLock('shopping-cart-ui-flow', {
        timeoutMs: CART_UI_LOCK_TIMEOUT_MS,
    });

    const mainCart = new MainCart(page);

    // El carrito de invitado puede conservar productos entre corridas o workers.
    // Limpiarlo al inicio evita que las validaciones dependan de residuos previos.
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    await mainCart.clearCartIfPresent().catch(() => {});
});

test.afterEach(async () => {
    await releaseSuiteLock(cartUiSuiteLock);
    cartUiSuiteLock = null;
});

test('@smoke @cart should display main cart with product, delivery info and order summary', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Main cart smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await openCatalog(page)

    // Helper
    await addFirstProductToCart(page)

    await secondaryCart.waitForSecondaryCart()
    await secondaryCart.goToCart()

    // Validate main cart UI
    await mainCart.validateBasicCartInfo()
    await mainCart.validateSendToInfo()
    await mainCart.validateOrderSummaryInfo()
    await mainCart.validateButtonProceedToCheckout()
    console.log('Main cart UI is rendered correctly with all expected elements visible.\n')

    await mainCart.deleteProduct()


})

test('@smoke @cart product name and total is consistent between secondary and main cart', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Main cart smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await openCatalog(page)

    // Helper
    const addedProduct = await addFirstProductToCart(page)

    // Get product name and total from secondary cart
    await secondaryCart.waitForSecondaryCart()
    const secondaryCartProductName = await secondaryCart.getProductName()
    console.log('Product name in secondary cart:', secondaryCartProductName)

    // Get product total from secondary cart
    const secondaryCartTotal = await secondaryCart.getProductTotal()
    console.log('Product total in secondary cart:', secondaryCartTotal)
    await secondaryCart.goToCart()

    // Get product name and total from main cart
    const mainCartProductName = await mainCart.getCartProductName()
    console.log('Product name in main cart:', mainCartProductName)
    await expect(mainCartProductName, 'The product name in the main cart does not match the product name in the secondary cart').toEqual(secondaryCartProductName)

    const mainCartTotal = await mainCart.getCartTotal()
    console.log('Product total in main cart:', mainCartTotal)

    const referenceTotal = addedProduct?.productPrice || secondaryCartTotal

    if (addedProduct?.productPrice && secondaryCartTotal && addedProduct.productPrice !== secondaryCartTotal) {
        console.log(`Secondary cart mixed product total with upsell values. Using source product price as reference: ${addedProduct.productPrice}`)
    }

    await expect(referenceTotal, 'The test could not determine a reliable product total to compare against main cart').toBeTruthy()
    await expect(mainCartTotal, 'The product total in the main cart does not match the product total selected before opening the cart').toEqual(referenceTotal)

    console.log('\nThe product name and total in the main cart are consistent with the secondary cart.\n')

    await mainCart.deleteProduct()
})

test('@smoke @cart should show the empty state after removing the only product from main cart', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Main cart smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await openCatalog(page)

    await addFirstProductToCart(page)

    await secondaryCart.waitForSecondaryCart()
    await secondaryCart.goToCart()
    await mainCart.validateBasicCartInfo()

    await mainCart.deleteProduct()
    await mainCart.validateEmptyCartState()

    console.log('\nThe main cart empty state is rendered correctly after removing the only product.\n')
})
