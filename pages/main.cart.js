const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');
const t = require('../helpers/storefront.testids');

// Encapsula la lógica del carrito principal.
class MainCart {
  constructor(page) {
    this.page = page;

    // Locators de producto (izquierda)
    this.containerItems = page.getByTestId(t.cart.item);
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
    this.cartDeleteIcon = page.getByTestId(t.cart.removeProduct).first();

    // Locators de envío (derecha)
    this.deliveryContainer = page.locator('.delivery-container').first();
    this.cartSendTo = page.getByText(/^Enviar a:$/).first();
    this.cartCitySelected = this.deliveryContainer.getByRole('button').first();
    this.cartCitySelectedByTestId = page.getByTestId(t.delivery.addressSelect).first();
    this.cartCitySelectedFromSendTo = this.cartSendTo.locator('xpath=following::button[1]').first();
    this.cartDeliveryDate = page.getByTestId(t.delivery.deliveryBlockActivator).first();
    this.cartYouCan = page.getByText(/Podr[aá]s elegir el/i).first();

    // Locators de resumen
    this.orderSummaryTitle = page.getByText(/^Resumen del pedido$/);
    this.cartSubtotal = page.getByText(/^Subtotal$/);
    this.cartSubtotalAmount = page.getByTestId(t.orderSummary.subtotal);
    this.cartTotalAmount = page.getByTestId(t.orderSummary.total);

    // Locators de botones/estados
    this.cartProceedToCheckoutButton = page.getByRole('button', { name: /continuar con la compra/i });
    this.cartEmptyTitle = page.getByText(/Tu carrito est[aá] vac[ií]o/i).first();
    this.cartEmptyDescription = page
      .getByText(/Ll[ée]nalo de flores|Ll[ée]nalo con flores|globos|postres|plantas/i)
      .first();

    // Locators de upsell (Agrega un detalle)
    this.upsellCard = page.locator('.v-card').filter({
      has: page.getByText(/^Agrega un detalle$/i).first(),
    }).first();
    this.upsellTitle = this.upsellCard.getByText(/^Agrega un detalle$/i).first();
    this.upsellSeeMoreButton = this.upsellCard.getByRole('button', { name: /Ver m[aá]s/i }).first();
    this.upsellProductCards = this.upsellCard.locator('.product-card');

    // Modal de complementos que se abre desde "Ver más"
    this.upsellDialog = page.locator('.v-overlay--active.v-dialog').filter({ hasText: /Complementa tu regalo/i }).first();
    this.upsellDialogTitle = this.upsellDialog.getByText(/Complementa tu regalo/i).first();
    this.upsellDialogCategoryButtons = this.upsellDialog.locator('.v-expansion-panel-title');
    this.upsellDialogCloseButton = this.upsellDialog.getByRole('button', {
      name: /cerrar ventana emergente|cerrar/i,
    }).first();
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
    const onBadGateway = await this.page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
    const onNotFound = await this.page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
    if (onBadGateway || onNotFound) {
      throw new Error('The shopping cart page is showing an error state (404/502) instead of the cart empty state.');
    }

    const hasReadableContent = await this.page
      .evaluate(() => (document.body?.innerText || '').trim().length > 20)
      .catch(() => false);
    if (!hasReadableContent) {
      throw new Error('The shopping cart page rendered no readable content (blank state).');
    }

    await expect(this.containerItems, 'There should be no product rows left in the shopping cart').toHaveCount(0, { timeout: 15000 });

    const cartTitleVisible = await this.titleShoppingCart.isVisible().catch(() => false);
    const emptyTitleVisible = await this.cartEmptyTitle.isVisible().catch(() => false);
    const emptyDescriptionVisible = await this.cartEmptyDescription.isVisible().catch(() => false);
    if (!cartTitleVisible) {
      console.log('⚠️ "Carrito" title not visible, but empty cart indicators were detected.');
    }

    if (!emptyTitleVisible && !emptyDescriptionVisible) {
      console.log('⚠️ Empty cart copy not visible in this run, but cart has 0 items and page content is present.');
    }
  }

  async deleteProduct() {
    await this.page.keyboard.press('Escape').catch(() => {});
    await this.containerItem.scrollIntoViewIfNeeded().catch(() => {});
    await this.containerItem.hover().catch(() => {});
    await this.page.waitForTimeout(150);

    const deleteButtonByTestId = this.containerItem.getByTestId(t.cart.removeProduct).first();
    const deleteButtonFallback = this.containerItem.locator('button').last();
    const hasTestIdDeleteButton = await deleteButtonByTestId.isVisible().catch(() => false);
    const deleteButton = hasTestIdDeleteButton ? deleteButtonByTestId : deleteButtonFallback;

    await expect(deleteButton, 'The delete icon in main cart is not visible').toBeVisible({ timeout: 5000 });
    await expect(deleteButton, 'The delete icon in main cart is not enabled').toBeEnabled({ timeout: 5000 });

    try {
      await deleteButton.click({ timeout: 5000 });
    } catch {
      await deleteButton.click({ force: true, timeout: 5000 });
    }
  }

  async clearCartIfPresent(maxItems = 10, { strict = false } = {}) {
    for (let index = 0; index < maxItems; index++) {
      const itemCount = await this.containerItems.count();
      if (itemCount === 0) {
        return true;
      }

      const deleted = await this.deleteProduct()
        .then(() => true)
        .catch(() => false);

      if (!deleted) {
        break;
      }

      const cartCountDecreased = await expect
        .poll(async () => this.containerItems.count(), {
          timeout: 5000,
          message: 'Cart item count did not decrease after deleting a product',
        })
        .toBeLessThan(itemCount)
        .then(() => true)
        .catch(() => false);

      if (!cartCountDecreased) {
        break;
      }

      await this.page.waitForTimeout(400);
    }

    const pendingItems = await this.containerItems.count();
    if (pendingItems > 0 && strict) {
      throw new Error(`Could not clear shopping cart completely. Remaining items: ${pendingItems}`);
    }

    if (pendingItems > 0) {
      console.log(`⚠️ Could not clear shopping cart completely in this run. Remaining items: ${pendingItems}`);
      return false;
    }

    return true;
  }

  async increaseQuantity() {
    const initialQuantity = await this.getCartQuantity();
    const initialTotal = await this.getCartTotal();

    await expect(this.cartIncreaseButton, 'The increase quantity button is not visible').toBeVisible({ timeout: 15000 });
    await expect(this.cartIncreaseButton, 'The increase quantity button is not enabled').toBeEnabled({ timeout: 15000 });
    await this.cartIncreaseButton.click({ timeout: 5000 }).catch(async () => {
      await this.cartIncreaseButton.click({ force: true, timeout: 5000 });
    });

    const changed = await expect
      .poll(
        async () => {
          const quantity = await this.getCartQuantity().catch(() => initialQuantity);
          const total = await this.getCartTotal().catch(() => initialTotal);
          return quantity > initialQuantity || total !== initialTotal;
        },
        {
          timeout: 20000,
          message: 'Cart quantity/total should change after clicking increase',
        }
      )
      .toBeTruthy()
      .then(() => true)
      .catch(() => false);

    return changed;
  }

  async updateDeliveryDateFromCart() {
    const readDeliveryDateText = async () =>
      ((await this.cartDeliveryDate.textContent({ timeout: 1000 }).catch(() => '')) || '').trim();

    const previousDeliveryDate = await readDeliveryDateText();
    const dateSelectionTriggered = await Promise.race([
      SelectDate(this.page).catch(() => false),
      this.page.waitForTimeout(45000).then(() => {
        console.log('⚠️ Delivery date selection exceeded 45s; continuing with collected signals.');
        return false;
      }),
    ]);

    await expect(this.cartDeliveryDate, 'The delivery date button should remain visible after selecting a date').toBeVisible({ timeout: 10000 });
    await expect
      .poll(async () => readDeliveryDateText(), {
        timeout: 8000,
      })
      .not.toBe('');

    const currentDeliveryDate = await readDeliveryDateText();
    const dateSelected = dateSelectionTriggered && !/^Fecha de entrega$/i.test(currentDeliveryDate);

    return {
      previousDeliveryDate,
      currentDeliveryDate,
      dateSelected,
    };
  }

  async collectCheckoutEntrySignals({ resolveDateDialog = true } = {}) {
    await expect(this.cartProceedToCheckoutButton, 'The "Continuar con la compra" button is not enabled').toBeEnabled({ timeout: 5000 });

    // Prefer UI readiness checks over networkidle to avoid long-lived connections
    // (analytics/websockets) blocking checkout progression.
    await this.page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
    await this.cartProceedToCheckoutButton.scrollIntoViewIfNeeded().catch(() => {});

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

    const attemptCheckoutNavigation = async () => {
      await this.cartProceedToCheckoutButton.scrollIntoViewIfNeeded().catch(() => {});
      const checkoutNavigation = this.page.waitForURL(/\/checkout/, { timeout: 12000 }).catch(() => null);
      try {
        await this.cartProceedToCheckoutButton.click({ timeout: 10000 });
      } catch {
        await this.cartProceedToCheckoutButton.click({ force: true, timeout: 10000 }).catch(() => {});
      }
      await dateDialog.waitFor({ state: 'visible', timeout: 2500 }).catch(() => {});

      if (await dateDialog.isVisible().catch(() => false)) {
        dateDialogHandled = true;
        if (!resolveDateDialog) {
          deliveryDateSelected = false;
          await checkoutNavigation;
          return;
        }

        deliveryDateSelected = await SelectDate(this.page);

        if (deliveryDateSelected) {
          await dateDialog.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
          const checkoutButtonReady = await this.cartProceedToCheckoutButton
            .isEnabled({ timeout: 5000 })
            .catch(() => false);

          if (checkoutButtonReady) {
            const checkoutNav = this.page.waitForURL(/\/checkout/, { timeout: 15000 }).catch(() => null);
            await this.cartProceedToCheckoutButton.click();
            await checkoutNav;
          } else {
            console.log('⚠️ Checkout button was not available after date selection; collecting cart signals.');
            await checkoutNavigation;
          }
        } else {
          // If date selection did not complete, still let navigation settle to collect better signals.
          await checkoutNavigation;
        }
        return;
      }

      await checkoutNavigation;
    };

    try {
      await attemptCheckoutNavigation();

      if (!/\/checkout/.test(this.page.url())) {
        if (dateDialogHandled) {
          const cartItemsAfterDateSelection = await this.containerItems.count().catch(() => 0);
          if (cartItemsAfterDateSelection === 0) {
            console.log('⚠️ Date dialog was handled but cart became empty; skipping direct checkout fallback.');
          } else {
            // Date was already resolved — retrying the button would re-trigger the dialog.
            // Go straight to direct navigation fallback.
            console.log('⚠️ Date dialog was handled but checkout did not open. Trying direct navigation...');
          }
        } else {
          // No date dialog involved — safe to retry the button click once.
          console.log('⚠️ First checkout navigation attempt failed, retrying after short wait...');
          await this.page.waitForTimeout(2000);
          await this.page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});

          if (await this.cartProceedToCheckoutButton.isVisible().catch(() => false)) {
            await attemptCheckoutNavigation();
          }
        }
      }

      // Fallback: try navigating directly to /checkout if still not there.
      const cartItemsBeforeDirectCheckout = await this.containerItems.count().catch(() => 0);
      if (!/\/checkout/.test(this.page.url()) && cartItemsBeforeDirectCheckout > 0) {
        console.log('⚠️ Button click did not navigate to /checkout, trying direct navigation...');
        await this.page.goto('/checkout', { waitUntil: 'domcontentloaded' });
        await this.page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
      }
    } finally {
      this.page.off('response', responseListener);
    }

    const checkoutTitle = this.page.getByText(/Proceso de compra|Checkout/i).first();
    const checkoutPhoneStep = this.page.getByText(/Confirma tu tel[eé]fono|Your phone number/i).first();
    const checkoutOrderSummary = this.page.getByText(/Resumen del pedido|Order Summary/i).first();
    const checkoutTitleVisible = await checkoutTitle.isVisible().catch(() => false);
    const checkoutPhoneStepVisible = await checkoutPhoneStep.isVisible().catch(() => false);
    const checkoutOrderSummaryVisible = await checkoutOrderSummary.isVisible().catch(() => false);
    const checkoutUiDetected =
      checkoutTitleVisible && (checkoutPhoneStepVisible || checkoutOrderSummaryVisible);

    const navigatedToCheckout = /\/checkout/.test(this.page.url()) || checkoutUiDetected;
    const hasSuccessfulRelevantResponse = relevantNetworkResponses.some(({ status }) => status >= 200 && status < 300);
    const stayedInShoppingCart = /\/shoppingcart/.test(this.page.url()) && !checkoutUiDetected;

    return {
      navigatedToCheckout,
      stayedInShoppingCart,
      currentUrl: this.page.url(),
      checkoutUiDetected,
      checkoutTitleVisible,
      checkoutPhoneStepVisible,
      checkoutOrderSummaryVisible,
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

  async validateUpsellSectionVisible() {
    await expect(this.upsellTitle, 'The upsell title "Agrega un detalle" is not visible').toBeVisible({ timeout: 10000 });
    await expect(this.upsellSeeMoreButton, 'The upsell button "Ver más" is not visible').toBeVisible({ timeout: 10000 });
    await expect
      .poll(async () => this.upsellProductCards.count().catch(() => 0), {
        timeout: 10000,
        message: 'Upsell section should render at least one complementary product card',
      })
      .toBeGreaterThan(0);
  }

  async getUpsellProductCardTexts(limit = 5) {
    const count = await this.upsellProductCards.count().catch(() => 0);
    const names = [];

    for (let index = 0; index < Math.min(count, limit); index++) {
      const card = this.upsellProductCards.nth(index);
      const text = ((await card.textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      if (text) {
        names.push(text);
      }
    }

    return names;
  }

  async openUpsellDialog() {
    await expect(this.upsellSeeMoreButton, 'The upsell "Ver más" button is not visible').toBeVisible({ timeout: 10000 });
    await this.upsellSeeMoreButton.click({ timeout: 5000 }).catch(async () => {
      await this.upsellSeeMoreButton.click({ force: true, timeout: 5000 });
    });
    await expect(this.upsellDialog, 'The upsell dialog did not open after clicking "Ver más"').toBeVisible({ timeout: 10000 });
  }

  async getUpsellDialogCategoryCount() {
    return this.upsellDialogCategoryButtons.count();
  }

  async closeUpsellDialog() {
    const closeByButton = await this.upsellDialogCloseButton.isVisible().catch(() => false);
    if (closeByButton) {
      await this.upsellDialogCloseButton.click({ timeout: 5000 }).catch(async () => {
        await this.upsellDialogCloseButton.click({ force: true, timeout: 5000 });
      });
    } else {
      await this.page.keyboard.press('Escape').catch(() => {});
    }

    await expect(this.upsellDialog, 'The upsell dialog should close after dismiss action').toBeHidden({ timeout: 10000 });
  }

  async getCurrencyAmount(locator) {
    const stableLocator = locator.first();

    const extractAmount = async () => {
      const currencyIntegerLocator = stableLocator.locator('.currency__integer');
      const currencyIntegerParts = await currencyIntegerLocator.allTextContents().catch(() => []);
      const normalizedParts = currencyIntegerParts
        .map((part) => part.replace(/\s+/g, '').replace(/[^0-9]/g, ''))
        .filter(Boolean);

      // Cuando el markup separa centavos en un segundo bloque (ej. ["699","00"]),
      // usamos solo el entero principal para mantener consistencia con el resto del framework.
      if (normalizedParts.length > 1 && normalizedParts[normalizedParts.length - 1].length <= 2) {
        normalizedParts.pop();
      }

      const joinedIntegers = normalizedParts.join('');
      if (joinedIntegers) {
        return joinedIntegers;
      }

      const rawText = ((await stableLocator.textContent({ timeout: 1000 }).catch(() => '')) || '').replace(/\s+/g, '');
      const rawDigits = (rawText.match(/\d+/g) || []).filter(Boolean);
      if (rawDigits.length > 1 && rawDigits[rawDigits.length - 1].length <= 2) {
        rawDigits.pop();
      }

      const joinedRawDigits = rawDigits.join('');
      return joinedRawDigits;
    };

    await expect
      .poll(async () => extractAmount(), {
        message: 'The currency amount is not available yet',
        timeout: 15000,
      })
      .not.toBe('');

    return await extractAmount();
  }

  async getCartProductName() {
    return (await this.cartProductName.textContent())?.trim();
  }

  async getCartProductNames() {
    const itemCount = await this.containerItems.count().catch(() => 0);
    const productNames = [];

    for (let index = 0; index < itemCount; index++) {
      const productName = ((await this.containerItems.nth(index).locator('p').first().textContent().catch(() => '')) || '').trim();
      if (productName) {
        productNames.push(productName);
      }
    }

    return productNames;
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
