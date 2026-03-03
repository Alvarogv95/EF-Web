const { test, expect } = require('@playwright/test');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { MainCart } = require('../../pages/main.cart');
const { Checkout } = require('../../pages/checkout');
const { addFirstProductToCart } = require('../../helpers/catalog.helpers');
const { SelectDate } = require('../../helpers/DateToday.helper');

test('@smoke should render checkout UI correctly', async ({ page }) => {

    const secondaryCart = new SecondaryCart(page);
    const mainCart = new MainCart(page);
    const checkout = new Checkout(page);

    await page.goto('https://ef-storefront-web-qa.enviaflores.com/florerias-nuevo-leon/monterrey')

    await test.step('Add a product from catalog', async () => {
        // Helpers
        await SelectDate(page)
        await addFirstProductToCart(page)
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
