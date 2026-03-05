import { Page, Locator, expect } from '@playwright/test';

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del checkout

class Checkout {
    constructor(page) {

        //Locators left side  - steps
        this.page = page;
        this.titleCheckout = page.locator('.v-col.v-col-12.title-xs-semibold.md--title-l-semibold.text-black-primary') // text "Checkout"
        this.yourPhone = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary').first() // step "Your phone"
        this.shippingAddress = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary').nth(1) // step "Shipping address"
        this.dateAndSchedule = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary').nth(2) // step "Date and schedule"
        this.addMessage = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary').nth(3) // step "Add a message"
        this.completeYouPayment = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary').nth(4) // step "Complete your payment"

        // Locators left side - step your phone number
        this.phoneInput = page.locator('input[inputmode="numeric"]');
        this.nextButton1 = page.locator('.v-card.v-theme--enviafloresTheme.v-card--density-default.rounded-lg.v-card--variant-flat.pa-2.pa-md-4').first().locator('.v-btn__content') // button "Next" step your phone

        // Locators left side - step shipping address
        // Esto solo será utilizado en caso de que el usuario ya tenga dirección guardada
        this.destinatario = page.locator('.text-ellipsis.cursor-pointer.body-2-semibold.md--body-1-semibold')
        this.direcccionDestinatario = page.locator('.body-2-regular.text-truncate')
        this.nextButton2 = page.locator('.v-card.v-theme--enviafloresTheme.v-card--density-default.rounded-lg.v-card--variant-flat.pa-2.pa-md-4').nth(1).locator('.v-btn__content').nth(1) // button "Next" step your phone


        // Locators right side - order summary
        this.orderSummary = page.locator('.v-col.v-col-12.d-flex.flex-column.ga-3 .title-xs-semibold.text-black-primary') // text "Order summary"
        this.subtotalText = page.locator('.d-flex.lg--body-1-regular.body-2-regular.justify-space-between.text-black-primary')
        this.total = page.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer') // amount 

        // locator right side - your products
        this.yourProductsText = page.locator('.d-flex.align-center.justify-space-between.mb-4 .title-xs-semibold.text-black-primary')
        this.imageProduct = page.locator('.v-col.v-col-12.d-flex.flex-column .v-img__img.v-img__img--contain') // src image product
        this.nameProduct = page.locator('.body-2-regular.text-black-primary.text-truncate') // text name product
        this.priceProduct = page.locator('.d-inline-flex.ga-1.text-black-primary.flex-column .currency__integer')

    } // end constructor

    async validateStepsVisible(){
        await expect(this.titleCheckout, 'The title "Checkout" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.yourPhone, 'The step "Your phone" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.shippingAddress, 'The step "Shipping address" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.dateAndSchedule, 'The step "Date and schedule" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.addMessage, 'The step "Add a message" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.completeYouPayment, 'The step "Complete your payment" is not visible').toBeVisible({ timeout: 3000 });
    } // end async function

    async validateOrdersSummaryInfo(){
        await expect(this.orderSummary, 'The text "Order summary" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.subtotalText, 'The "Subtotal" text in the order summary is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.total, 'The total amount in the order summary is not visible').toBeVisible({ timeout: 3000 });
    } // end async function

    async validateYourProductsInfo(){
        await expect(this.yourProductsText, 'The text "Your products" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.imageProduct, 'The product image in the checkout is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.nameProduct, 'The product name in the checkout is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.priceProduct, 'The product price in the checkout is not visible').toBeVisible({ timeout: 3000 });
    }

    async validateVisibilityOfPhoneInput(){ //validate if the phone input is visible and can be filled
        await expect(this.phoneInput, 'The phone input is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.phoneInput, 'The phone input is not enabled').toBeEnabled({ timeout: 3000 });
    }
    
    async validateVisibilityAddressSelected(){
        await expect()
    }

    async getProductName(){
        return (await this.nameProduct.textContent())?.trim();
    }

    async getProductImageSrc(){
        return await this.imageProduct.getAttribute('src');
    }

    async getProductPrice(){
        return (await this.priceProduct.textContent())?.trim();
    }

    async getTotalAmount(){
        return (await this.total.textContent())?.trim();
    }

} // end class 

module.exports = { Checkout };