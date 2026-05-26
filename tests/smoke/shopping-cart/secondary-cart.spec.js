const { test, expect } = require('@playwright/test');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { addSecondProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de secondary cart en smoke para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe.configure({ timeout: 180000 });



// UI validation
test('@smoke @cart should render secondary cart UI correctly', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Secondary cart smoke is currently unstable on firefox (PDP/cart flow intermittently closes context).');
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

    // Helper
    await addSecondProductToCart(page)

    await secondaryCart.waitForSecondaryCart()
    await secondaryCart.validateBasicProductInfo()
    await secondaryCart.validateGoToCartButton()
    console.log('Secondary cart UI is rendered correctly with all expected elements visible.\n')

    await secondaryCart.deleteProduct()
})
