const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../pages/main.cart');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { addFirstProductToCart, addSecondProductToCart } = require('../../helpers/catalog.helpers');
const { catalogPath } = require('../../helpers/routes.helper');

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

test('@smoke should display the secondary cart with correct information after adding a product', async ({ page }) => {
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

    // Helper
    await addFirstProductToCart(page)

    // locators catalog product
    const locatorNameProductCatalog = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular').first()
    const locatorPriceProductCatalog = page.locator('span .currency__integer').first()

    // textContent catalog product
    const textNameProductCatalog = (await locatorNameProductCatalog.textContent())?.trim()
    console.log('Text name product catalog:', textNameProductCatalog)

    const textPriceProductCatalog = (await locatorPriceProductCatalog.textContent())?.trim()
    console.log('Price product catalog:', textPriceProductCatalog)

    await secondaryCart.waitForSecondaryCart()

    // textContent secondary cart
    const secondaryCartName = await secondaryCart.getProductName()
    console.log('\nText name product secondary cart:', secondaryCartName)

    const secondaryCartPrice = await secondaryCart.getProductPrice()
    console.log('Price product secondary cart:', secondaryCartPrice)

    const secondaryCartTotal = await secondaryCart.getProductTotal()
    console.log('TTotal product secondary cart:', secondaryCartTotal)

    // assertions data catalog vs data secondary cart
    await expect(secondaryCartName, 'The product name in the catalog is not visible in the cart secondary').toContain(textNameProductCatalog)
    await expect(secondaryCartPrice, 'The product price in the catalog is not visible in the cart secondary').toContain(textPriceProductCatalog)
    await expect(secondaryCartTotal, 'The product total in the secondary cart does not match the product price in the catalog').toContain(textPriceProductCatalog)

    console.log('\nThe product information in the secondary cart matches the product information in the catalog.')

    await secondaryCart.deleteProduct()
    
})
