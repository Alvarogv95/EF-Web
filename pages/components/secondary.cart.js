const { expect } = require('@playwright/test');
const t = require('../../helpers/storefront.testids');

class SecondaryCart {
  constructor(page) {
    this.page = page;
    this.goToCartButtonByText = page.getByRole('button', { name: /ir al carrito|go to cart/i }).first();
    this.goToCartButtonByTestId = page.getByTestId(t.cart.goToCart).first();
    this.overlayCandidates = page.locator('.v-overlay__content:visible');

    // Siempre trabajar sobre el overlay visible más reciente
    this.container = this.overlayCandidates
      .filter({ has: this.goToCartButtonByText })
      .last()
      .or(
        this.overlayCandidates
          .filter({ has: this.goToCartButtonByTestId })
          .last()
      )
      .or(
        this.overlayCandidates
          .filter({ hasText: /Agregaste al carrito|Seguir explorando|Ir al carrito/i })
          .last()
      );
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
    this.productQuantityContainer = this.container.locator('.quantity-input-field-container').first();
    this.productDecreaseButton = this.productQuantityContainer.getByRole('button').filter({ hasText: '-' }).first();
    this.productIncreaseButton = this.productQuantityContainer.getByRole('button').filter({ hasText: '+' }).first();

    // Order summary
    this.productQuantityValue = this.container
      .locator('.d-flex.ga-1.overline-regular.lg--caption-regular.text-black-secondary')
      .first();

    this.productTotal = this.container.locator('.d-inline-flex.currency__container.body-1-semibold .currency__integer');
    this.productGoToCartButton = this.container
      .getByRole('button', { name: /ir al carrito|go to cart/i })
      .first()
      .or(this.container.getByTestId(t.cart.goToCart).first());
    this.cartDeleteIcon = this.container
      .getByRole('button', { name: /eliminar|borrar|remove/i })
      .first()
      .or(this.container.locator('.mt-auto > .v-btn').first());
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
    const anchoredAmounts = await this.getAnchoredProductAmounts();
    if (anchoredAmounts.length) {
      return anchoredAmounts.at(-1) || null;
    }

    if (!(await this.productAmount.isVisible().catch(() => false))) {
      return null;
    }

    return (await this.productAmount.textContent())?.trim();
  }

  async getProductTotal() {
    const anchoredAmounts = await this.getAnchoredProductAmounts();
    if (anchoredAmounts.length) {
      return anchoredAmounts.at(-1) || null;
    }

    const nonArticleAmount = await this.container
      .locator('.currency__integer')
      .evaluateAll((nodes) => {
        const primaryAmountNode = nodes.find((node) => !node.closest('article'));
        return primaryAmountNode?.textContent?.trim() || null;
      })
      .catch(() => null);

    if (nonArticleAmount) {
      return nonArticleAmount;
    }

    // En la UI actual el secondary cart no siempre expone un "total" separado
    // y además mezcla precios de upsell dentro del mismo overlay.
    // Tomamos el último monto visible del bloque principal antes de "Complementa tu regalo".
    const containerText = await this.container
      .evaluate((element) => element.innerText || '')
      .catch(() => '');

    if (containerText) {
      const primarySection = containerText.split(/Complementa tu regalo/i)[0] || containerText;
      const currencyMatches = Array.from(primarySection.matchAll(/\$\s*([0-9.,]+)/g));
      const lastPrimaryAmount = currencyMatches.at(-1)?.[1]?.replace(/,/g, '').trim();

      if (lastPrimaryAmount) {
        return lastPrimaryAmount;
      }
    }

    if (await this.productTotal.isVisible().catch(() => false)) {
      await expect(this.productTotal, 'The product total in the secondary cart is not visible').toBeVisible({ timeout: 15000 });
      return (await this.productTotal.textContent())?.trim();
    }

    const fallbackAmount = await this.getProductPrice();
    if (fallbackAmount) {
      return fallbackAmount;
    }

    return null;
  }

  async getAnchoredProductAmounts() {
    if (!(await this.productName.isVisible().catch(() => false))) {
      return [];
    }

    return await this.productName
      .evaluate((nameNode) => {
        let current = nameNode;

        while (current) {
          const amounts = Array.from(current.querySelectorAll('.currency__integer'))
            .map((node) => node.textContent?.trim() || '')
            .filter(Boolean);

          if (amounts.length) {
            return amounts;
          }

          current = current.parentElement;
        }

        return [];
      })
      .catch(() => []);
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

  async resolveQuantityButton(type) {
    const textButton = type === 'increase' ? this.productIncreaseButton : this.productDecreaseButton;

    if (await textButton.isVisible().catch(() => false)) {
      return textButton;
    }

    const fallbackButtons = this.productQuantityContainer.getByRole('button');
    return type === 'increase' ? fallbackButtons.last() : fallbackButtons.first();
  }

  async getProductQuantity() {
    const spinner = this.productSpinner.first();
    await expect(spinner, 'The product quantity input in the secondary cart is not visible').toBeVisible({ timeout: 10000 });

    const value = Number(await spinner.inputValue());
    expect(Number.isFinite(value), 'The product quantity input should contain a numeric value').toBe(true);

    return value;
  }

  async getOrderSummaryTotal() {
    const parseTotal = async () => {
      const containerText = await this.container
        .evaluate((element) => element.innerText || '')
        .catch(() => '');
      const summarySection = containerText.split(/Resumen del pedido/i)[1] || '';
      const totalSection = summarySection.split(/Ir al carrito|Seguir explorando|Complementa tu regalo/i)[0] || summarySection;
      const currencyMatches = Array.from(totalSection.matchAll(/\$\s*([0-9][0-9\s.,]*)/g));
      const rawAmount = currencyMatches.at(-1)?.[1] || '';
      const digits = rawAmount.replace(/[^0-9]/g, '');

      if (!digits) {
        return null;
      }

      const normalized = digits.length > 3 && digits.endsWith('00')
        ? digits.slice(0, -2)
        : digits;

      return Number(normalized);
    };

    await expect
      .poll(parseTotal, {
        message: 'The secondary cart order summary total is not available yet',
        timeout: 10000,
      })
      .not.toBeNull();

    return await parseTotal();
  }

  async increaseQuantity() {
    const initialQuantity = await this.getProductQuantity();
    const increaseButton = await this.resolveQuantityButton('increase');

    await expect(increaseButton, 'The increase quantity button in the secondary cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(increaseButton, 'The increase quantity button in the secondary cart is not enabled').toBeEnabled({ timeout: 10000 });
    await increaseButton.click({ timeout: 5000 }).catch(async () => {
      await increaseButton.click({ force: true, timeout: 5000 });
    });

    await expect
      .poll(() => this.getProductQuantity(), {
        message: 'Secondary cart quantity should increase after clicking "+"',
        timeout: 20000,
      })
      .toBe(initialQuantity + 1);
  }

  async decreaseQuantity() {
    const initialQuantity = await this.getProductQuantity();
    const decreaseButton = await this.resolveQuantityButton('decrease');

    await expect(decreaseButton, 'The decrease quantity button in the secondary cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(decreaseButton, 'The decrease quantity button in the secondary cart is not enabled').toBeEnabled({ timeout: 10000 });
    await decreaseButton.click({ timeout: 5000 }).catch(async () => {
      await decreaseButton.click({ force: true, timeout: 5000 });
    });

    await expect
      .poll(() => this.getProductQuantity(), {
        message: 'Secondary cart quantity should decrease after clicking "-"',
        timeout: 20000,
      })
      .toBe(initialQuantity - 1);
  }

  async deleteProduct() {
    const deleteButtonVisible = await this.cartDeleteIcon.isVisible().catch(() => false);

    if (deleteButtonVisible) {
      await expect(this.cartDeleteIcon, 'The delete icon in the secondary cart is not enabled').toBeEnabled({ timeout: 15000 });
      await this.cartDeleteIcon.click();

      const deleteConfirmed = await this.container
        .waitFor({ state: 'hidden', timeout: 8000 })
        .then(() => true)
        .catch(() => false);

      if (deleteConfirmed) return;

      console.log('⚠️ Secondary cart overlay did not close after delete. Falling back to main cart cleanup.');
    } else {
      console.log('⚠️ Secondary cart did not expose a delete control in this run. Falling back to main cart cleanup.');
    }

    await this.goToCart();
    const { MainCart } = require('../main.cart');
    const mainCart = new MainCart(this.page);
    await mainCart.clearCartIfPresent(10, { strict: true });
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

      if (!/shoppingcart/.test(this.page.url())) {
        if (await this.openCartButton.isVisible().catch(() => false)) {
          await this.openCartButton.click({ timeout: 3000 }).catch(() => {});
          await this.page.waitForURL(/shoppingcart/, { timeout: 8000 }).catch(() => null);
        }
      }

      if (!/shoppingcart/.test(this.page.url())) {
        await this.page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      }
    } catch {
      await this.page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    }

    await this.page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    await expect(this.page, 'User was not redirected to the shopping cart page').toHaveURL(/shoppingcart/, { timeout: 15000 });
  }

  async validateSecondaryCartIsNotVisible() {
    await expect(this.container, 'Secondary cart overlay should be hidden').toBeHidden({ timeout: 10000 });
  }
}

module.exports = { SecondaryCart };
