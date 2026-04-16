const { test, expect } = require('@playwright/test');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { addSecondProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

test.describe.configure({ timeout: 60000 });



// UI validation
test('@smoke should render secondary cart UI correctly', async ({ page }) => {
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
