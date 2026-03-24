const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del carrito principal 

class MainCart {
    constructor(page) {
        this.page = page; 
        
        // Locators left side
        this.containerItem = page.getByTestId('shopping-cart-item') // row product in cart
        this.titleShoppingCart = page.getByText(/^Carrito$/); // text shopping cart
        this.cartProductName = this.containerItem.locator('p').first()
        this.cartProductImage = this.containerItem.locator('img').first()
        this.cartproductCurrency = this.containerItem.locator('.currency__symbol').first()
        this.cartproductAmount = this.containerItem.locator('.currency__integer').first()
        this.cartProductSpinner = this.containerItem.locator('input[inputmode="numeric"]')
        this.cartDeleteIcon = this.containerItem.locator('.actions-container.actions-container__primary').first()

        // Locators right side
        this.cartSendTo = page.getByText(/^Enviar a:$/)
        this.cartCitySelected = page.getByTestId('delivery-address-select') // text of city selected
        this.cartDeliveryDate = page.getByTestId('btn-activator-delivery-block-select') // text of delivery date
        this.cartYouCan = page.getByText(/Podr[aá]s elegir el/i) // text

        // Locators order summary
        this.orderSummaryTitle = page.getByText(/^Resumen del pedido$/)
        this.cartSubtotal = page.getByText(/^Subtotal$/)
        this.cartSubtotalAmount = page.getByTestId('order-subtotal').locator('.currency__integer')
        this.cartTotalAmount = page.getByTestId('order-total').locator('.currency__integer')

        // Locators buttons
        this.cartProceedToCheckoutButton = page.getByRole('button', { name: /continuar con la compra/i })

    } // end constructor

    async validateBasicCartInfo(){
        await expect(this.containerItem, 'The row of the product in the cart is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.titleShoppingCart, 'The title "Shopping cart" is not visible').toBeVisible( { timeout: 3000 });

        await expect(this.cartProductName, 'The product name in the cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartProductName, 'The product name in the cart is empty').not.toBeEmpty();

        await expect(this.cartProductImage, 'The product image in the cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartproductCurrency, 'The product currency in the cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartproductAmount, 'The product amount in the cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartProductSpinner, 'The product spinner in the cart is not visible').toBeVisible( { timeout: 3000});
    }

    async validateSendToInfo() {
         await expect(this.cartSendTo, 'The "Send to" text is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartCitySelected, 'The city selected in the cart is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartDeliveryDate, 'The delivery date in the cart is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartYouCan, 'The "You can" text in the cart is not visible').toBeVisible({ timeout: 3000 });
    }

    async validateOrderSummaryInfo() {
        await expect(this.orderSummaryTitle, 'The title "Order summary" is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartSubtotal, 'The "Subtotal" text in the order summary is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartSubtotalAmount, 'The subtotal amount in the order summary is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartTotalAmount, 'The total amount in the order summary is not visible').toBeVisible({ timeout: 3000 });
    }

    async validateButtonProceedToCheckout() {
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not enabled').toBeEnabled({ timeout: 3000 });
    }

    async deleteProduct() {
        await expect(this.cartDeleteIcon, 'The delete icon in the main cart is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.cartDeleteIcon, 'The delete icon in the main cart is not enabled').toBeEnabled({ timeout: 15000 });
        await this.cartDeleteIcon.click();
    }

    async goToCheckout(){
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not enabled').toBeEnabled({ timeout: 3000 });
        await this.cartProceedToCheckoutButton.click()
        const dateDialog = this.page.getByRole('dialog').filter({ hasText: /¿Cuándo lo entregamos\?/i }).first();
        const deliveryDateRequired = await dateDialog.isVisible().catch(() => false);

        if (deliveryDateRequired) {
            const dateSelected = await SelectDate(this.page);

            if (!dateSelected) {
                throw new Error('Checkout was blocked by the delivery date modal, and no valid delivery date could be selected.');
            }

            await this.cartProceedToCheckoutButton.click();
        }

        console.log('"Continue with purchase" button clicked')
        await this.page.waitForLoadState('networkidle').catch(() => {})

        if (!/checkout/.test(this.page.url())) {
            throw new Error(
                `Checkout is still blocked in QA storefront. After selecting a valid delivery date, clicking "Continuar con la compra" kept the browser at ${this.page.url()}.`
            );
        }
    }


    // left side 
    async getCartProductName() {
        return (await this.cartProductName.textContent())?.trim();
    }

    async getCartProductAmount() {
        return (await this.cartproductAmount.textContent())?.trim();
    }

    // right side 
    async getCartCitySelected() {
        return (await this.cartCitySelected.textContent())?.trim();
    }

    async getCartDeliveryDate() {
        return (await this.cartDeliveryDate.textContent())?.trim();
    }

    // order summary
    async getCartTotal() {
         return (await this.cartTotalAmount.textContent())?.trim();
    }

} // end class 

module.exports = { MainCart };
