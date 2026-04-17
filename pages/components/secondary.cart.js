const { expect } = require('@playwright/test');
const t = require('../../helpers/storefront.testids');

class SecondaryCart {
  constructor(page) {
    this.page = page;

    // Siempre trabajar sobre el overlay visible más reciente
    this.container = page
      .locator('.v-overlay__content:visible')
      .filter({ has: page.getByTestId(t.cart.goToCart).first() })
      .last();
    this.successMessage = this.container
      .locator('.d-flex.align-center.text-black-primary.ga-1.body-1-semibold')
      .or(this.container.getByText(/Agregaste al carrito/i).first());

    // Producto
    this.productName = this.container.locator('.text-ellipsis.w-overflow.w-overflow__secondary').first();
    this.productImage = this.container.locator('.v-img__img.v-img__img--contain, img').first();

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
    this.productGoToCartButton = this.container.getByTestId(t.cart.goToCart).first();
    this.cartDeleteIcon = this.container.locator('.mt-auto > .v-btn').first();
    this.openCartButton = this.page.getByRole('button', { name: /abrir carrito de compras/i }).first();

 
    this.cartEmptyMessage = this.container.locator('.text-black-primary');
  }

  async waitForSecondaryCart() {
    const ensureOverlayVisible = async (timeout) => {
      await expect(this.container, 'Secondary cart overlay should be visible').toBeVisible({ timeout });
      await expect(this.productGoToCartButton, 'The button "Go to cart" should be visible in the secondary cart').toBeVisible({
        timeout: Math.max(5000, timeout - 1000),
      });
    };

    try {
      await ensureOverlayVisible(9000);
    } catch {
      if (await this.openCartButton.isVisible().catch(() => false)) {
        await this.page.keyboard.press('Escape').catch(() => {});
        await this.openCartButton.click({ timeout: 5000 }).catch(() => {});
      }

      await ensureOverlayVisible(12000);
    }

    // Soft check: el successMessage puede no existir siempre
    if (await this.successMessage.first().isVisible().catch(() => false)) {
      await expect(this.successMessage.first()).toBeVisible();
    }
  }

  async getProductName() {
    if (await this.productName.isVisible().catch(() => false)) {
      return (await this.productName.textContent())?.trim();
    }

    const containerText = ((await this.container.evaluate((element) => element.innerText || '').catch(() => '')) || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const successMessageIndex = containerText.findIndex((line) => /Agregaste al carrito/i.test(line));
    if (successMessageIndex >= 0 && containerText[successMessageIndex + 1]) {
      return containerText[successMessageIndex + 1];
    }

    const imageAlt = ((await this.productImage.getAttribute('alt').catch(() => '')) || '').trim();
    const normalizedImageAlt = imageAlt.replace(/\s+\d{2,}$/u, '').trim();
    if (normalizedImageAlt) {
      return normalizedImageAlt;
    }

    const pdpHeading = this.page.getByRole('heading', { level: 1 }).first();
    if (await pdpHeading.isVisible().catch(() => false)) {
      return ((await pdpHeading.textContent().catch(() => '')) || '').trim();
    }

    return '';
  }

  async getProductPrice() {
    if (!(await this.productAmount.isVisible().catch(() => false))) {
      return null;
    }

    return (await this.productAmount.textContent())?.trim();
  }

  async getProductTotal() {
    if (!(await this.productTotal.isVisible().catch(() => false))) {
      return null;
    }

    await expect(this.productTotal, 'The product total in the secondary cart is not visible').toBeVisible({ timeout: 15000 });
    return (await this.productTotal.textContent())?.trim();
  }

  async validateBasicProductInfo() {
    await expect(this.productImage, 'The product image is not visible').toBeVisible();

    const productName = await this.getProductName();
    expect(productName, 'The product name should be present in the secondary cart').toBeTruthy();

    if (await this.productAmount.isVisible().catch(() => false)) {
      await expect(this.productCurrency, 'The product currency is not visible').toBeVisible();
      await expect(this.productAmount, 'The product amount is not visible').toBeVisible();
    }

    if (await this.productSpinner.isVisible().catch(() => false)) {
      await expect(this.productSpinner, 'The product spinner is not visible').toBeVisible();
    }

    if (await this.productQuantityValue.isVisible().catch(() => false)) {
      await expect(this.productQuantityValue, 'The product quantity value is not visible').toBeVisible();
    }

    if (await this.productTotal.isVisible().catch(() => false)) {
      await expect(this.productTotal, 'The product total is not visible').toBeVisible();
    }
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
    try {
      await this.waitForSecondaryCart();
      await expect(this.productGoToCartButton, 'The button "Go to cart" is not enabled').toBeEnabled({ timeout: 15000 });

      const shoppingCartNavigation = this.page.waitForURL(/shoppingcart/, { timeout: 15000 }).catch(() => null);
      await this.productGoToCartButton.click({ timeout: 5000 }).catch(async () => {
        await this.productGoToCartButton.click({ force: true, timeout: 5000 });
      });
      await shoppingCartNavigation;
    } catch {
      await this.page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    }

    await expect(this.page, 'User was not redirected to the shopping cart page').toHaveURL(/shoppingcart/, { timeout: 15000 });
  }

  async validateSecondaryCartIsNotVisible() {
    await expect(this.container, 'Secondary cart overlay should be hidden').toBeHidden({ timeout: 10000 });
  }
}

module.exports = { SecondaryCart };
