const { expect } = require('@playwright/test');

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del checkout

class Checkout {
    constructor(page) {

        //Locators left side  - steps
        this.page = page;
        this.titleCheckout = page.getByText(/Proceso de compra|Checkout/) // text "Checkout"
        this.yourPhone = page.getByText(/Your phone number|Confirma tu teléfono/) // step "Your phone"
        this.shippingAddress = page.getByText(/Shipping address|Elige a quién enviarlo/) // step "Shipping address"
        this.dateAndSchedule = page.getByText(/Date and schedule|Escoge un horario/) // step "Date and schedule"
        this.addMessage = page.getByText(/Add a message|Agrega una dedicatoria/) // step "Add a message"
        this.completeYouPayment = page.getByText(/Complete your payment|Completa el pago/) // step "Complete your payment"

        // Locators left side - step your phone number
        this.phoneInput = page.locator('input[inputmode="numeric"]');
        this.nextButton = page.getByText(/Siguiente|Next/)

        // Locators left side - step shipping address
        // Esto solo será utilizado en caso de que el usuario ya tenga dirección guardada
        this.destinatario = page.locator('.text-ellipsis.cursor-pointer.body-2-semibold.md--body-1-semibold') // text
        this.direcccionDestinatario = page.locator('.w-100.d-flex.flex-column.overflow-hidden .body-2-regular.text-truncate') // text

        // Locators right side - order summary
        this.orderSummary = page.getByText(/Resumen del pedido|Order Summary/)
        this.subtotalText = page.locator('.d-flex.lg--body-1-regular.body-2-regular.justify-space-between.text-black-primary')
        this.total = page.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer') // amount value

        // locator right side - your products
        this.yourProductsText = page.getByText(/Your products|Tus productos/)
        this.imageProduct = page.locator('.v-col.v-col-12.d-flex.flex-column .v-img__img.v-img__img--contain') // src image product
        this.nameProduct = page.locator('.body-2-regular.text-black-primary.text-truncate') // text name product
        this.priceProduct = page.locator('.d-inline-flex.ga-1.text-black-primary.flex-column .currency__integer') // amount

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
    
    // your products
    async getProductName(){
        return (await this.nameProduct.textContent())?.trim();
    }

    async getProductImageSrc(){
        return await this.imageProduct.getAttribute('src');
    }

    async getProductPrice(){
        return (await this.priceProduct.textContent())?.trim();
    }

    // order sumary final total
    async getTotalAmount(){
        return (await this.total.textContent())?.trim();
    }

} // end class 

module.exports = { Checkout };
