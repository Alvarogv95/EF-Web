const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../pages/main.cart');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { addFirstProductToCart } = require('../../helpers/catalog.helpers');
const { catalogPath } = require('../../helpers/routes.helper');

test.describe.configure({ timeout: 90000 });


test('@smoke should display main cart with product, delivery info and order summary', async ({ page }) => {
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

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

test('@smoke product name and total is consistent between secondary and main cart', async ({ page }) => {
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

    // Helper
    await addFirstProductToCart(page)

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
    await expect(mainCartTotal, 'The product total in the main cart does not match the product total in the secondary cart').toEqual(secondaryCartTotal)

    console.log('\nThe product name and total in the main cart are consistent with the secondary cart.\n')

    await mainCart.deleteProduct()
})

test('@smoke should update the product quantity and recalculate the order summary in main cart', async ({ page }) => {
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

    await addFirstProductToCart(page)

    await secondaryCart.waitForSecondaryCart()
    await secondaryCart.goToCart()
    await mainCart.validateOrderSummaryInfo()

    const unitPrice = Number(await mainCart.getCartProductAmount())
    const initialQuantity = await mainCart.getCartQuantity()
    const initialSubtotal = Number(await mainCart.getCartSubtotal())
    const initialTotal = Number(await mainCart.getCartTotal())

    await expect(initialQuantity, 'The initial product quantity in the main cart should start at 1').toBe(1)
    await expect(initialSubtotal, 'The initial subtotal should match the unit price of the only product in the cart').toBe(unitPrice)
    await expect(initialTotal, 'The initial total should match the unit price of the only product in the cart').toBe(unitPrice)

    await mainCart.increaseQuantity()

    const updatedQuantity = await mainCart.getCartQuantity()
    const updatedSubtotal = Number(await mainCart.getCartSubtotal())
    const updatedTotal = Number(await mainCart.getCartTotal())

    await expect(updatedQuantity, 'The product quantity did not increase after clicking the plus button').toBe(initialQuantity + 1)
    await expect(updatedSubtotal, 'The subtotal did not recalculate after increasing the quantity').toBe(unitPrice * updatedQuantity)
    await expect(updatedTotal, 'The total did not recalculate after increasing the quantity').toBe(unitPrice * updatedQuantity)

    console.log('\nThe main cart quantity update recalculated the subtotal and total correctly.\n')

    await mainCart.deleteProduct()
})

test('@smoke should show the empty state after removing the only product from main cart', async ({ page }) => {
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath)

    await addFirstProductToCart(page)

    await secondaryCart.waitForSecondaryCart()
    await secondaryCart.goToCart()
    await mainCart.validateBasicCartInfo()

    await mainCart.deleteProduct()
    await mainCart.validateEmptyCartState()

    console.log('\nThe main cart empty state is rendered correctly after removing the only product.\n')
})
