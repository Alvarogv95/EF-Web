const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../pages/home.page')
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { MainCart } = require('../../pages/main.cart');
const { Checkout } = require('../../pages/checkout');
const { LoginPage } = require('../../pages/login.page');


const { addFirstProductToCart } = require('../../helpers/catalog.helpers');
const { SelectDate } = require('../../helpers/DateToday.helper');

test('@smoke should render checkout UI correctly', async ({ page }) => {

    const loginPage = new LoginPage(page);
    const homePage = new HomePage(page)
    const secondaryCart = new SecondaryCart(page);
    const mainCart = new MainCart(page);
    const checkout = new Checkout(page);
    

    await test.step('Login', async () => {
        await loginPage.login(process.env.USER_EMAIL, process.env.USER_PASSWORD)
        console.log('\nUser logged in successfully and proceeded to checkout page.')
        
        // Detectar modal opcional de notificaciones
        const notificationsModal = page.locator('.wzrk-alert')
        const buttonLater = page.getByRole('button', { name: 'Quizá después' })

        try {
            await notificationsModal.waitFor({ state: 'visible', timeout: 4000 })

            await buttonLater.click()
            await notificationsModal.waitFor({ state: 'hidden' })

            console.log('Optional notifications modal was closed')

        } catch {
            console.log('Notifications modal did not appear')

        } // end try catch
    }) // end step
    await test.step('Select location and date', async () => {
        await homePage.selectLocation('Nuevo León', 'Monterrey')
        await homePage.selectToday()
        await homePage.clickViewGifts()
        console.log('\nUbication and date was selected\n')
    })
    

    await test.step('Add a product from catalog', async () => {

       /* const locatorDeliveryDate = page.locator('.text-black-primary.body-2-regular.lg--body-1-regular').nth(1)
        await expect(locatorDeliveryDate, 'The delivery date selector is not visible on the product catalog page').toBeVisible({ timeout: 5000 })
        await locatorDeliveryDate.click() */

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

        /*const loginText = page.locator('.text-center.title-xs-semibold.text-black-primary')

        if (await loginText.isVisible( { timeout: 5000}).catch(() => false)) {
            await loginPage.login(process.env.USER_EMAIL, process.env.USER_PASSWORD)
        }
        console.log('\nUser logged in successfully and proceeded to checkout page.\n')
|       */

        await expect(page, 'User was not redirected to the checkout page').toHaveURL(/checkout/)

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
