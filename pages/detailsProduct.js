const { expect } = require('@playwright/test');
const t = require('../helpers/storefront.testids');

// Reusable for product details flows.

class DetailsProducto {
    constructor(page) {
        this.page = page;

        this.productTitle = page
            .locator('.d-flex.justify-space-between.align-center .title-xs-semibold.text-ellipsis.text-black-primary')
            .first()
            .or(page.getByRole('heading', { level: 1 }).first());
        this.mainImage = page.locator('.base-image, .v-window-item--active img').first();
        this.shareButton = page.getByRole('button', { name: /compartir/i });
        this.descriptionButton = page.getByRole('button', { name: /ver descripci[oó]n/i });
        this.deliveryAddress = page.getByTestId(t.delivery.addressSelect);
        this.deliveryDate = page.getByTestId(t.delivery.deliveryBlockActivator);
        this.addToCartButton = page.getByTestId(t.product.addToCartButton);
        this.shippingGateButton = page.getByRole('button', { name: /¿A d[oó]nde quieres enviar\?/i }).first();
        this.sendToTitle = page.getByText(/^Enviar a:$/);
        this.deliveryInformation = page.getByText(/Podr[aá]s elegir el horario de entrega al pagar/i);
        this.priceContainer = page.locator('.currency__container').first();
        this.priceInteger = page.locator('.currency__integer').first();
    }

    async waitForLoaded({ allowShippingGate = false } = {}) {
        await expect(this.productTitle, 'The product details title is not visible').toBeVisible({ timeout: 15000 });

        if (!allowShippingGate) {
            await expect(this.addToCartButton, 'The PDP add to cart button is not visible').toBeVisible({ timeout: 15000 });
            return;
        }

        await expect
            .poll(
                async () =>
                    (await this.addToCartButton.isVisible().catch(() => false)) ||
                    (await this.shippingGateButton.isVisible().catch(() => false)),
                {
                    timeout: 15000,
                    message: 'PDP should expose either add-to-cart button or shipping gate button',
                }
            )
            .toBeTruthy();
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

        for (let attempt = 0; attempt < 3; attempt++) {
            await this.page.keyboard.press('Escape').catch(() => {});
            await this.addToCartButton.scrollIntoViewIfNeeded().catch(() => {});
            await this.addToCartButton
                .evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }))
                .catch(() => {});
            await this.page.waitForTimeout(150);

            try {
                await this.addToCartButton.click({ timeout: 5000 });
                return;
            } catch (error) {
                const message = String(error?.message || error || '');
                const recoverableClickIssue = /outside of the viewport|intercepts pointer events|not visible|timeout/i.test(message);

                if (recoverableClickIssue) {
                    try {
                        await this.addToCartButton.click({ force: true, timeout: 5000 });
                        return;
                    } catch {
                        // Fallback when Playwright keeps reporting viewport issues on sticky/mobile layouts.
                        const domClickWorked = await this.addToCartButton
                            .dispatchEvent('click')
                            .then(() => true)
                            .catch(() => false);

                        if (domClickWorked) {
                            return;
                        }

                        const evaluateClickWorked = await this.addToCartButton
                            .evaluate((node) => {
                                node.click();
                            })
                            .then(() => true)
                            .catch(() => false);

                        if (evaluateClickWorked) {
                            return;
                        }
                    }
                }

                if (attempt === 2) {
                    throw error;
                }

                await this.page.keyboard.press('PageDown').catch(() => {});
                await this.page.mouse.wheel(0, 500).catch(() => {});
                await this.page.waitForTimeout(250);
            }
        }
    }

    getDeliveryDateDialog() {
        return this.page.getByRole('dialog').filter({ hasText: /¿Cuándo lo entregamos\?/i }).first();
    }

    async getProductName() {
        return (await this.productTitle.textContent())?.trim();
    }

    async getProductPrice() {
        const integerParts = await this.priceContainer
            .locator('.currency__integer')
            .allTextContents()
            .catch(() => []);

        const normalizedParts = integerParts
            .map((part) => part.replace(/\s+/g, '').replace(/[^0-9]/g, ''))
            .filter(Boolean);

        // El storefront puede separar miles y centavos en nodos distintos.
        // Conservamos el monto entero del producto para compararlo con carrito.
        if (normalizedParts.length > 1 && normalizedParts[normalizedParts.length - 1].length <= 2) {
            normalizedParts.pop();
        }

        const joinedAmount = normalizedParts.join('');
        if (joinedAmount) {
            return joinedAmount;
        }

        return (await this.priceInteger.textContent())?.replace(/[^0-9]/g, '').trim();
    }
}

module.exports = { DetailsProducto };
