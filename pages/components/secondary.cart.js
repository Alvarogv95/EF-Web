const { expect } = require('@playwright/test');

class SecondaryCart {
  constructor(page) {
    this.page = page;

    // Siempre trabajar sobre el overlay visible más reciente
    this.container = page.locator('.v-overlay__content:visible').last();
    this.successMessage = this.container.locator('.d-flex.align-center.text-black-primary.ga-1.body-1-semibold');

    // Producto
    this.productName = this.container.locator('.text-ellipsis.w-overflow.w-overflow__secondary');
    this.productImage = this.container.locator('.v-img__img.v-img__img--contain');

    this.productCurrency = this.container
      .locator('.currency__symbol.align-self-start.currency__symbol--superscript')
      .first();

    this.productAmount = this.container.locator('.currency__integer').first();

    // Si hay más inputs numéricos en página, amarra al contenedor
    this.productSpinner = this.container.locator('input[inputmode="numeric"]');

    // Order summary
    this.productQuantityValue = this.container
      .locator('.d-flex.ga-1.overline-regular.lg--caption-regular.text-black-secondary')
      .first();

    this.productTotal = this.container.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer');
    this.productGoToCartButton = this.container.getByRole('button', { name: /ir al carrito/i }).first();
    this.cartDeleteIcon = this.container.locator('.mt-auto > .v-btn').first();

 
    this.cartEmptyMessage = this.container.locator('.text-black-primary');
  }

  async waitForSecondaryCart() {
    await expect(this.container, 'Secondary cart overlay should be visible').toBeVisible({ timeout: 16000 });
    await expect(this.productName, 'Secondary cart product name should be visible').toBeVisible({ timeout: 15000 });

    // Soft check: el successMessage puede no existir siempre
    if (await this.successMessage.first().isVisible().catch(() => false)) {
      await expect(this.successMessage.first()).toBeVisible();
    }
  }

  async getProductName() {
    return (await this.productName.textContent())?.trim();
  }

  async getProductPrice() {
    return (await this.productAmount.textContent())?.trim();
  }

  async getProductTotal() {
    await expect(this.productTotal, 'The product total in the secondary cart is not visible').toBeVisible({ timeout: 15000 });
    return (await this.productTotal.textContent())?.trim();
  }

  async validateBasicProductInfo() {
    await expect(this.productName, 'The product name is not visible').toBeVisible();
    await expect(this.productImage, 'The product image is not visible').toBeVisible();
    await expect(this.productCurrency, 'The product currency is not visible').toBeVisible();
    await expect(this.productAmount, 'The product amount is not visible').toBeVisible();
    await expect(this.productSpinner, 'The product spinner is not visible').toBeVisible();
    await expect(this.productQuantityValue, 'The product quantity value is not visible').toBeVisible();
    await expect(this.productTotal, 'The product total is not visible').toBeVisible();
  }

  async validateGoToCartButton() {
    await expect(this.productGoToCartButton, 'The button "Go to cart" is not visible').toBeVisible({ timeout: 15000 });
  }

  async deleteProduct() {
    await expect(this.cartDeleteIcon, 'The delete icon in the secondary cart is not visible').toBeVisible({ timeout: 15000 });
    await expect(this.cartDeleteIcon, 'The delete icon in the secondary cart is not enabled').toBeEnabled({ timeout: 15000 });
    await this.cartDeleteIcon.click();
  }

  async goToCart() {
    await expect(this.productGoToCartButton, 'The button "Go to cart" is not enabled').toBeEnabled({ timeout: 15000 });
    await this.productGoToCartButton.click();
    await expect(this.page, 'User was not redirected to the shopping cart page').toHaveURL(/shoppingcart/);
  }

  async validateSecondaryCartIsNotVisible() {
    await expect(this.container, 'Secondary cart overlay should be hidden').toBeHidden({ timeout: 10000 });
  }
}

module.exports = { SecondaryCart };
