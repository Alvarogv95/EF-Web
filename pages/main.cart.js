const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');

// Encapsula la lógica del carrito principal.
class MainCart {
  constructor(page) {
    this.page = page;

    // Locators de producto (izquierda)
    this.containerItems = page.getByTestId('shopping-cart-item');
    this.containerItem = this.containerItems.first();
    this.titleShoppingCart = page.getByText(/^Carrito$/);

    this.cartProductName = this.containerItem.locator('p').first();
    this.cartProductImage = this.containerItem.locator('img').first();
    this.cartProductCurrency = this.containerItem.locator('.currency__symbol').first();
    this.cartProductAmount = this.containerItem.locator('.currency__container').first();
    this.cartQuantityContainer = this.containerItem.locator('.quantity-input-field-container').first();
    this.cartProductSpinner = this.cartQuantityContainer.locator('input[inputmode="numeric"]').first();
    this.cartDecreaseButton = this.cartQuantityContainer.getByRole('button').filter({ hasText: '-' }).first();
    this.cartIncreaseButton = this.cartQuantityContainer.getByRole('button').filter({ hasText: '+' }).first();
    this.cartDeleteIcon = page.getByTestId('remove-product-button').first();

    // Locators de envío (derecha)
    this.deliveryContainer = page.locator('.delivery-container').first();
    this.cartSendTo = page.getByText(/^Enviar a:$/).first();
    this.cartCitySelected = this.deliveryContainer.getByRole('button').first();
    this.cartCitySelectedByTestId = page.getByTestId('delivery-address-select').first();
    this.cartCitySelectedFromSendTo = this.cartSendTo.locator('xpath=following::button[1]').first();
    this.cartDeliveryDate = page.getByTestId('btn-activator-delivery-block-select').first();
    this.cartYouCan = page.getByText(/Podr[aá]s elegir el/i).first();

    // Locators de resumen
    this.orderSummaryTitle = page.getByText(/^Resumen del pedido$/);
    this.cartSubtotal = page.getByText(/^Subtotal$/);
    this.cartSubtotalAmount = page.getByTestId('order-subtotal');
    this.cartTotalAmount = page.getByTestId('order-total');

    // Locators de botones/estados
    this.cartProceedToCheckoutButton = page.getByRole('button', { name: /continuar con la compra/i });
    this.cartEmptyTitle = page.getByText(/Tu carrito est[aá] vac[ií]o/i).first();
    this.cartEmptyDescription = page
      .getByText(/Ll[ée]nalo de flores|Ll[ée]nalo con flores|globos|postres|plantas/i)
      .first();
  }

  async resolveCartCitySelectedLocator() {
    const candidates = [
      this.cartCitySelectedByTestId,
      this.cartCitySelected,
      this.cartCitySelectedFromSendTo,
    ];

    for (const locator of candidates) {
      if (await locator.isVisible().catch(() => false)) {
        return locator;
      }
    }

    return this.cartCitySelectedByTestId;
  }

  async validateBasicCartInfo() {
    await expect
      .poll(async () => this.containerItems.count(), {
        message: 'The shopping cart should have at least one product row',
        timeout: 15000,
      })
      .toBeGreaterThan(0);

    await expect(this.containerItem, 'The row of the product in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.titleShoppingCart, 'The title "Carrito" is not visible').toBeVisible({ timeout: 10000 });

    await expect(this.cartProductName, 'The product name in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartProductName, 'The product name in the cart is empty').not.toBeEmpty();

    await expect(this.cartProductImage, 'The product image in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartProductCurrency, 'The product currency in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartProductAmount, 'The product amount in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartProductSpinner, 'The product spinner in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartIncreaseButton, 'The increase quantity button is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartDecreaseButton, 'The decrease quantity button is not visible').toBeVisible({ timeout: 10000 });
  }

  async validateSendToInfo() {
    await expect(this.cartSendTo, 'The "Enviar a:" text is not visible').toBeVisible({ timeout: 10000 });

    const cityLocator = await this.resolveCartCitySelectedLocator();
    await expect(cityLocator, 'The city selected in the cart is not visible').toBeVisible({ timeout: 10000 });

    await expect(this.cartDeliveryDate, 'The delivery date in the cart is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartYouCan, 'The "Podrás elegir..." text in the cart is not visible').toBeVisible({ timeout: 10000 });
  }

  async validateOrderSummaryInfo() {
    await expect(this.orderSummaryTitle, 'The title "Resumen del pedido" is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartSubtotal, 'The "Subtotal" text in the order summary is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartSubtotalAmount, 'The subtotal amount in the order summary is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartTotalAmount, 'The total amount in the order summary is not visible').toBeVisible({ timeout: 10000 });
  }

  async validateButtonProceedToCheckout() {
    await expect(this.cartProceedToCheckoutButton, 'The "Continuar con la compra" button is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.cartProceedToCheckoutButton, 'The "Continuar con la compra" button is not enabled').toBeEnabled({ timeout: 10000 });
  }

  async validateEmptyCartState() {
    await expect(this.titleShoppingCart, 'The shopping cart title should remain visible on empty state').toBeVisible({ timeout: 10000 });
    await expect(this.containerItems, 'There should be no product rows left in the shopping cart').toHaveCount(0, { timeout: 15000 });

    const emptyTitleVisible = await this.cartEmptyTitle.isVisible().catch(() => false);
    const emptyDescriptionVisible = await this.cartEmptyDescription.isVisible().catch(() => false);

    expect(
      emptyTitleVisible || emptyDescriptionVisible,
      'Empty cart state message was not visible (title/description)'
    ).toBeTruthy();
  }

  async deleteProduct() {
    const deleteButton = this.page.getByTestId('remove-product-button').first();

    await expect(deleteButton, 'The delete icon in main cart is not visible').toBeVisible({ timeout: 15000 });
    await expect(deleteButton, 'The delete icon in main cart is not enabled').toBeEnabled({ timeout: 15000 });

    await this.page.keyboard.press('Escape').catch(() => {});

    try {
      await deleteButton.click({ timeout: 5000 });
    } catch {
      await deleteButton.click({ force: true, timeout: 5000 });
    }
  }

  async clearCartIfPresent(maxItems = 10) {
    for (let index = 0; index < maxItems; index++) {
      const itemCount = await this.containerItems.count();
      if (itemCount === 0) {
        return;
      }

      await this.deleteProduct();
      await this.page.waitForTimeout(700);
    }

    const pendingItems = await this.containerItems.count();
    if (pendingItems > 0) {
      throw new Error(`Could not clear shopping cart completely. Remaining items: ${pendingItems}`);
    }
  }

  async increaseQuantity() {
    const initialQuantity = await this.getCartQuantity();
    const initialTotal = await this.getCartTotal();

    await expect(this.cartIncreaseButton, 'The increase quantity button is not visible').toBeVisible({ timeout: 15000 });
    await expect(this.cartIncreaseButton, 'The increase quantity button is not enabled').toBeEnabled({ timeout: 15000 });
    await this.cartIncreaseButton.click();

    await this.page.waitForFunction(
      ({ initialQuantity, initialTotal }) => {
        const quantityInput = document.querySelector('[test-id="shopping-cart-item"] input[inputmode="numeric"]');
        const totalParts = Array.from(document.querySelectorAll('[test-id="order-total"] .currency__integer'))
          .map((element) => element.textContent?.trim() || '')
          .join('');

        return Boolean(
          quantityInput &&
          totalParts &&
          (Number(quantityInput.value) !== initialQuantity || totalParts !== initialTotal)
        );
      },
      { initialQuantity, initialTotal },
      { timeout: 15000 }
    );
  }

  async updateDeliveryDateFromCart() {
    const previousDeliveryDate = ((await this.cartDeliveryDate.textContent().catch(() => '')) || '').trim();
    const dateSelected = await SelectDate(this.page);

    await expect(this.cartDeliveryDate, 'The delivery date button should remain visible after selecting a date').toBeVisible({ timeout: 10000 });
    const currentDeliveryDate = ((await this.cartDeliveryDate.textContent().catch(() => '')) || '').trim();

    return {
      previousDeliveryDate,
      currentDeliveryDate,
      dateSelected,
    };
  }

  async collectCheckoutEntrySignals() {
    await expect(this.cartProceedToCheckoutButton, 'The "Continuar con la compra" button is not enabled').toBeEnabled({ timeout: 5000 });

    const relevantNetworkResponses = [];
    const allNetworkResponses = [];

    const responseListener = (response) => {
      const url = response.url();
      const entry = {
        url,
        status: response.status(),
        method: response.request().method(),
      };

      allNetworkResponses.push(entry);

      if (/shopping-cart|checkout|shipping|delivery|payment/i.test(url)) {
        relevantNetworkResponses.push(entry);
      }
    };

    this.page.on('response', responseListener);

    const dateDialog = this.page.getByRole('dialog').filter({ hasText: /¿Cuándo lo entregamos\?/i }).first();
    let dateDialogHandled = false;
    let deliveryDateSelected = null;

    try {
      await this.cartProceedToCheckoutButton.click();
      await dateDialog.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});

      if (await dateDialog.isVisible().catch(() => false)) {
        dateDialogHandled = true;
        deliveryDateSelected = await SelectDate(this.page);

        if (deliveryDateSelected) {
          await dateDialog.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
          await expect(this.cartProceedToCheckoutButton, 'The checkout button is not enabled after date selection').toBeEnabled({ timeout: 5000 });
          const checkoutNav = this.page.waitForURL(/\/checkout/, { timeout: 15000 }).catch(() => null);
          await this.cartProceedToCheckoutButton.click();
          await checkoutNav;
        }
      }

      await this.page.waitForURL(/\/checkout/, { timeout: 5000 }).catch(() => {});
    } finally {
      this.page.off('response', responseListener);
    }

    const navigatedToCheckout = /\/checkout/.test(this.page.url());
    const hasSuccessfulRelevantResponse = relevantNetworkResponses.some(({ status }) => status >= 200 && status < 300);
    const stayedInShoppingCart = /\/shoppingcart/.test(this.page.url());

    return {
      navigatedToCheckout,
      stayedInShoppingCart,
      currentUrl: this.page.url(),
      dateDialogHandled,
      deliveryDateSelected,
      hasSuccessfulRelevantResponse,
      relevantNetworkResponses,
      allNetworkResponses,
    };
  }

  async goToCheckout() {
    const signals = await this.collectCheckoutEntrySignals();
    console.log('"Continue with purchase" button clicked');

    if (!signals.navigatedToCheckout) {
      throw new Error(
        `Checkout did not open from shopping cart. Signals: ${JSON.stringify(signals)}`
      );
    }

    return signals;
  }

  async getCurrencyAmount(locator) {
    const currencyIntegerLocator = locator.locator('.currency__integer');
    await expect(currencyIntegerLocator.first(), 'The currency amount is not visible yet').toBeVisible({ timeout: 15000 });
    const currencyIntegerParts = await currencyIntegerLocator.allTextContents();
    return currencyIntegerParts.join('').replace(/\s+/g, '');
  }

  async getCartProductName() {
    return (await this.cartProductName.textContent())?.trim();
  }

  async getCartProductAmount() {
    return this.getCurrencyAmount(this.cartProductAmount);
  }

  async getCartQuantity() {
    return Number(await this.cartProductSpinner.inputValue());
  }

  async getCartCitySelected() {
    const cityLocator = await this.resolveCartCitySelectedLocator();
    return (await cityLocator.textContent())?.trim();
  }

  async getCartDeliveryDate() {
    return (await this.cartDeliveryDate.textContent())?.trim();
  }

  async getCartSubtotal() {
    return this.getCurrencyAmount(this.cartSubtotalAmount);
  }

  async getCartTotal() {
    return this.getCurrencyAmount(this.cartTotalAmount);
  }
}

module.exports = { MainCart };
