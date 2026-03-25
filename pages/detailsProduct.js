const { expect } = require('@playwright/test');

// Reusable for product details flows.

class DetailsProducto {
    constructor(page) {
        this.page = page;

        this.productTitle = page.locator('.d-flex.justify-space-between.align-center .title-xs-semibold.text-ellipsis.text-black-primary').first();
        this.mainImage = page.locator('.base-image, .v-window-item--active img').first();
        this.shareButton = page.getByRole('button', { name: /compartir/i });
        this.descriptionButton = page.getByRole('button', { name: /ver descripci[oó]n/i });
        this.deliveryAddress = page.getByTestId('delivery-address-select');
        this.deliveryDate = page.getByTestId('btn-activator-delivery-block-select');
        this.addToCartButton = page.getByTestId('add-to-cart-button');
        this.sendToTitle = page.getByText(/^Enviar a:$/);
        this.deliveryInformation = page.getByText(/Podr[aá]s elegir el horario de entrega al pagar/i);
        this.priceInteger = page.locator('.currency__integer').first();
    }

    async waitForLoaded() {
        await expect(this.productTitle, 'The product details title is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.addToCartButton, 'The PDP add to cart button is not visible').toBeVisible({ timeout: 15000 });
    }

    async validateElementsVisible() {
        await this.waitForLoaded();
        await expect(this.mainImage, 'The main product image is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.productTitle, 'The product title is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.productTitle, 'The product title is empty').not.toBeEmpty();
        await expect(this.priceInteger, 'The product price is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.descriptionButton, 'The product description button is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.sendToTitle, 'The title "Enviar a:" is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.shareButton, 'The share button is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.deliveryAddress, 'The delivery address selector is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.deliveryDate, 'The delivery date selector is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.deliveryInformation, 'The delivery information text is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.addToCartButton, 'The PDP add to cart button is not visible').toBeVisible({ timeout: 15000 });
        await expect(this.addToCartButton, 'The PDP add to cart button is not enabled').toBeEnabled({ timeout: 15000 });
    }

    async clickAddToCart() {
        await expect(this.addToCartButton, 'The PDP add to cart button is not enabled').toBeEnabled({ timeout: 15000 });
        await this.addToCartButton.click();
    }

    getDeliveryDateDialog() {
        return this.page.getByRole('dialog').filter({ hasText: /¿Cuándo lo entregamos\?/i }).first();
    }

    async getProductName() {
        return (await this.productTitle.textContent())?.trim();
    }
}

module.exports = { DetailsProducto };
