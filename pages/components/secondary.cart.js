import { Page, Locator, expect } from '@playwright/test';

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del carrito secundario

class SecondaryCart {
    constructor(page) {

        //Locators when econdary cart is visible
        this.page = page;
        this.container = page.locator('.v-overlay__content')
        this.successMessage = page.locator('.d-flex.align-center.text-black-primary.ga-1.body-1-semibold')
        this.productName = page.locator('.text-ellipsis.w-overflow.w-overflow__secondary')
        this.productImage = this.container.locator('.v-img__img.v-img__img--contain')
        this.productCurrency = page.locator('.v-overlay__content .currency__symbol.align-self-start.currency__symbol--superscript').first()
        this.productAmount = page.locator('.v-overlay__content .currency__integer').first()
        this.productSpinner = page.locator('input[inputmode="numeric"]')

        // Locators order summary
        this.productQuantityValue = page.locator('.d-flex.ga-1.overline-regular.lg--caption-regular.text-black-secondary').first()
        this.productTotal = page.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer')
        this.productGoToCartButton = page.locator('.text-decoration-none .v-btn__content')

        // Locators when secondary cart is not visible
        this.cartEmptyMessage = this.container.locator('.text-black-primary')
    }

    async getProductName() {
        return (await this.productName.textContent())?.trim();
    }

    async getProductPrice() {
        return (await this.productAmount.textContent())?.trim();
    } 

    async getProductTotal(){
        await expect(this.productTotal, 'The product total in the secondary cart is not visible').toBeVisible({ timeout: 2000 });
        return (await this.productTotal.textContent())?.trim();
    }

    async waitForSecondaryCart() {
        await expect(this.successMessage, 'The success message is not visible').toBeVisible({ timeout: 4000});
        await this.container.waitFor({ state: 'visible' });
    }

    async validateBasicProductInfo(){
        await expect(this.productName, 'The product name is not visible').toBeVisible();
        await expect(this.productImage, 'The product image is not visible').toBeVisible();
        await expect(this.productCurrency, 'The product currency is not visible').toBeVisible();
        await expect(this.productAmount, 'The product amount is not visible').toBeVisible();
        await expect(this.productSpinner, 'The product spinner is not visible').toBeVisible();
        await expect(this.productQuantityValue, 'The product quantity value is not visible').toBeVisible();
        await expect(this.productTotal, 'The product total is not visible').toBeVisible();
    }

    async validateGoToCartButton(){
        await expect(this.productGoToCartButton, 'The button "Go to cart" is not visible').toBeVisible({ timeout: 2000 });
    } 

    async goToCart(){
        await expect(this.productGoToCartButton, 'The button "Go to cart" is not enabled').toBeEnabled()
        await this.productGoToCartButton.click()
        console.log('"Go to cart" button clicked')
        await expect(this.page, 'User was not redirected to the shopping cart page').toHaveURL(/shoppingcart/)
    }

    // Secondary cart isnt visible
        async validateSecondaryCartIsNotVisible() {
            await expect(this.cartEmptyMessage, 'The secondary cart is visible when it should be hidden').toBeVisible();
        }
    }

module.exports = { SecondaryCart };
    