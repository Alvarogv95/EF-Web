const { expect } = require('@playwright/test');

class SecondaryCart {
  constructor(page) {
    this.page = page;

    // Siempre trabajar sobre el overlay visible más reciente
    this.container = page.locator('.v-overlay__content')
    this.successMessage = page.locator('.d-flex.align-center.text-black-primary.ga-1.body-1-semibold');

    // Product
    this.productName = page.locator('.text-ellipsis.w-overflow.w-overflow__secondary');
    this.productImage = page.locator('.v-overlay__content .v-img__img.v-img__img--contain');
    this.productAmount = page.locator('.v-overlay__content .currency__integer').first() // value content

    // Si hay más inputs numéricos en página, amarra al contenedor
    this.productSpinner = this.container.locator('input[inputmode="numeric"]');

    // Order summary
    this.productQuantityValue = this.container
      .locator('.d-flex.ga-1.overline-regular.lg--caption-regular.text-black-secondary')
      .first();

    this.cartDeleteIcon = page.locator('.mt-auto > .v-btn')


    this.productTotal = page.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer');
    this.productGoToCartButton = this.container.locator('.text-decoration-none .v-btn__content');

 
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
    await expect(this.productName, 'The product name in secondary cart is not visible').toBeVisible();
    await expect(this.productImage, 'The product image in secondary cart is not visible').toBeVisible();
    await expect(this.productAmount, 'The product amount in secondary cart is not visible').toBeVisible();
    await expect(this.productSpinner, 'The product spinner in secondary cart is not visible').toBeVisible();
    await expect(this.productQuantityValue, 'The product quantity value in secondary cart is not visible').toBeVisible();
    await expect(this.productTotal, 'The product total in secondary cart is not visible').toBeVisible();
    await expect(this.cartDeleteIcon, 'The delete icon in the secondary cart is not visible').toBeVisible()
  }

  async validateGoToCartButton() {
    await expect(this.productGoToCartButton, 'The button "Go to cart" is not visible').toBeVisible({ timeout: 15000 });
  }

  async deleteProduct(){
    await expect(this.cartDeleteIcon, 'The delete icon in the secondary cart is not enabled').toBeEnabled({ timeout: 5000 })
    await this.cartDeleteIcon.click()
    console.log('Product was eliminated in the secondary cart')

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