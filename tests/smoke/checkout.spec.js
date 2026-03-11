const { test, expect } = require('@playwright/test');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { MainCart } = require('../../pages/main.cart');
const { Checkout } = require('../../pages/checkout');
const { addSecondProductToCart } = require('../../helpers/catalog.helpers');
const { SelectDate } = require('../../helpers/DateToday.helper');
const { catalogPath } = require('../../helpers/routes.helper');

test('@smoke should render checkout UI correctly', async ({ page }) => {
    test.fixme(true, 'QA storefront blocks navigation from cart to checkout; quarantine until the site flow is fixed.');

    const secondaryCart = new SecondaryCart(page);
    const mainCart = new MainCart(page);
    const checkout = new Checkout(page);

    await page.goto(catalogPath)

    await test.step('Add a product from catalog', async () => {
        await SelectDate(page)
        await addSecondProductToCart(page)
    })

    await test.step('validate secondary cart UI is rendered correctly', async () => {
        // Validate secondary cart UI before going to main cart
        await secondaryCart.waitForSecondaryCart()
        await secondaryCart.validateBasicProductInfo()
        await secondaryCart.validateGoToCartButton()
        await secondaryCart.goToCart()
        console.log('Secondary cart UI is rendered correctly with all expected elements visible.\n')
    })


    await test.step('validate main cart UI is rendered correctly', async () => {
        // Validate main cart UI
        await mainCart.validateBasicCartInfo()
        await mainCart.validateSendToInfo()
        await mainCart.validateOrderSummaryInfo()
        await mainCart.validateButtonProceedToCheckout()
        await mainCart.goToCheckout()

        console.log('Main cart UI is rendered correctly with all expected elements visible.\n')
    })


    await test.step('validate checkout UI is rendered correctly', async () => {
        // Validate checkout UI
        await checkout.validateStepsVisible()
        await checkout.validateOrdersSummaryInfo()
        await checkout.validateYourProductsInfo()
        await checkout.validateVisibilityOfPhoneInput()
        console.log('Checkout UI is rendered correctly (steps, order summary, your products).\n')
    })


})
