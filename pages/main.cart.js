const { expect } = require('@playwright/test');

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del carrito principal 

class MainCart {
    constructor(page) {
        this.page = page; 
        
        // Locators left side
        this.containerItem = page.locator('.list-item') // row product in cart
        this.titleShoppingCart = page.locator('.v-col.v-col-12.title-xs-semibold.lg--title-l-semibold.text-black-primary.pt-5.pt-md-3'); // text shopping cart
        this.cartProductName = page.locator('.text-ellipsis.w-overflow.w-overflow')
        this.cartProductImage = page.locator('.list-item .v-img__img.v-img__img--contain')
        this.cartproductCurrency = page.locator('.list-item-after .currency__symbol.align-self-start.currency__symbol--superscript') 
        this.cartproductAmount = page.locator('.list-item-after .currency__integer') 
        this.cartProductSpinner = page.locator('input[inputmode="numeric"]')
        this.cartDeleteIcon = page.locator('.actions-container.actions-container__primary')

        // Locators right side
        this.cartSendTo = page.locator('.v-col.v-col-12.pt-0.pt-md-3.body-1-semibold.lg--title-xs-semibold.text-black-primary')
        this.cartCitySelected = page.locator('.text-black-primary.body-2-regular.lg--body-1-regular.text-ellipsis').first() // text of city selected
        this.cartDeliveryDate = page.locator('.text-ellipsis.text-black-primary').nth(1) // text of delivery date
        this.cartYouCan = page.locator('.markdown-renderer.d-inline-block') // text

        // Locators order summary
        this.cartSubtotal = page.locator('.d-flex.lg--body-1-regular.body-2-regular.justify-space-between.text-black-primary') // text 
        this.cartSubtotalAmount = page.locator('.d-flex.lg--body-1-regular.body-2-regular.justify-space-between.text-black-primary .currency__integer')
        this.cartTotalAmount = page.locator('.body-1-semibold.d-flex.justify-space-between .currency__integer')

        // Locators buttons
        this.cartProceedToCheckoutButton = page.getByRole('button', { name: /continuar con la compra/i })

    } // end constructor

    async validateBasicCartInfo(){
        await expect(this.containerItem, 'The row of the product in the main cart is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.titleShoppingCart, 'The title "Shopping cart" in the main cart is not visible').toBeVisible( { timeout: 3000 });

        await expect(this.cartProductName, 'The product name in the main cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartProductName, 'The product name in the main cart is empty').not.toBeEmpty();

        await expect(this.cartProductImage, 'The product image in the main cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartproductCurrency, 'The product currency in the main cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartproductAmount, 'The product amount in the main cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartProductSpinner, 'The product spinner in the main cart is not visible').toBeVisible( { timeout: 3000});
        await expect(this.cartDeleteIcon, 'The delete icon in the main cart is not visible').toBeVisible({ timeout: 3000 })
    }

    async validateSendToInfo() {
         await expect(this.cartSendTo, 'The "Send to" text is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartCitySelected, 'The city selected in the cart is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartDeliveryDate, 'The delivery date in the cart is not visible').toBeVisible({ timeout: 3000 });
         await expect(this.cartYouCan, 'The "You can" text in the cart is not visible').toBeVisible({ timeout: 3000 });
    }

    async validateOrderSummaryInfo() {
        await expect(this.cartSubtotal, 'The "Subtotal" text in the order summary is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartSubtotalAmount, 'The subtotal amount in the order summary is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartTotalAmount, 'The total amount in the order summary is not visible').toBeVisible({ timeout: 3000 });
    }

    async validateButtonProceedToCheckout() {
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not visible').toBeVisible({ timeout: 3000 });
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not enabled').toBeEnabled({ timeout: 3000 });
    }

    async deleteProduct(){
        await expect(this.cartDeleteIcon,'The delete icon in the main cart is not enabled').toBeEnabled({ timeout: 5000 })
        await this.cartDeleteIcon.click()
        console.log('Product was eliminated in the main cart')
    }
    async goToCheckout(){
        await expect(this.cartProceedToCheckoutButton, 'The "Continue with purchase" button is not enabled').toBeEnabled({ timeout: 3000 });
        await this.cartProceedToCheckoutButton.click()
        console.log('"Continue with purchase" button clicked')
        await this.page.waitForLoadState('networkidle').catch(() => {})
        await expect(this.page, 'The cart CTA did not redirect the user to checkout').toHaveURL(/checkout/)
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
