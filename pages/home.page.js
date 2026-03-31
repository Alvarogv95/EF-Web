const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeLocatorText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

class HomePage {
  constructor(page) {
    this.page = page;

    this.stateInput = page.getByTestId('input-state');
    this.cityInput = page.getByTestId('input-city');

    this.viewGiftsButton = page.getByTestId('btn-searchitems-home-delivery');
    this.appBannerDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Modal notificaciones (si aparece)
    this.notificationsModal = page.getByText('Activa las notificaciones', { exact: false });
    this.notificationsDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Delivery date
    this.deliveryDate = page.getByTestId('btn-activator-delivery-block-select');
    this.today = page.getByText(/Hoy|Today/)
    this.tomorrow = page.getByText(/Mañana|Tomorrow/)
    this.anotherDay = page.getByText(/Otro día|Another day/)

  }

  getExactDropdownOption(optionText) {
    const exactOptionMatcher = new RegExp(`^${escapeRegExp(optionText)}$`, 'i');

    return this.page
      .locator('.v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item-title')
      .filter({ hasText: exactOptionMatcher })
      .first();
  }

  async selectComboboxOption(inputLocator, optionText) {
    const expected = normalizeLocatorText(optionText);

    const hasSelectedExpectedValue = async () => {
      const inputValue = await inputLocator.inputValue().catch(() => '');
      const textContent = await inputLocator.textContent().catch(() => '');
      const value = normalizeLocatorText(inputValue || textContent);
      return value.includes(expected);
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      if (await hasSelectedExpectedValue()) {
        return;
      }

      await this.page.keyboard.press('Escape').catch(() => {});

      await expect(inputLocator).toBeVisible({ timeout: 15000 });
      await expect(inputLocator).toBeEnabled({ timeout: 15000 });

      try {
        await inputLocator.click({ timeout: 5000 });
      } catch {
        await inputLocator.click({ force: true, timeout: 5000 });
      }

      const supportsFill = await inputLocator
        .evaluate((element) => !element.hasAttribute('disabled'))
        .catch(() => true);
      if (supportsFill) {
        await inputLocator.fill('', { timeout: 5000 }).catch(() => {});
        await inputLocator.fill(optionText, { timeout: 5000 }).catch(() => {});
      }

      const option = this.getExactDropdownOption(optionText);
      const optionVisible = await option.isVisible({ timeout: 5000 }).catch(() => false);
      if (!optionVisible) {
        if (await hasSelectedExpectedValue()) {
          return;
        }

        await this.page.waitForTimeout(300);
        continue;
      }

      await option.scrollIntoViewIfNeeded();

      try {
        await option.click({ trial: true });
        await option.click({ timeout: 5000 });
      } catch (error) {
        const box = await option.boundingBox();
        if (!box) {
          if (attempt === 2) {
            throw error;
          }
          await this.page.waitForTimeout(300);
          continue;
        }

        await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }

      if (await hasSelectedExpectedValue()) {
        return;
      }
    }

    throw new Error(`Could not select combobox option "${optionText}" after retries.`);
  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await expect(this.stateInput).toBeVisible({ timeout: 15000 });
    const enabled = await expect
      .poll(async () => this.stateInput.isEnabled().catch(() => false), { timeout: 15000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false);

    if (!enabled) {
      console.log('⚠️ state input stayed disabled in home.goto; continuing with visible selector.');
    }
  }

  async dismissAppBannerIfPresent() {
    const btn = this.appBannerDismissBtn.first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => { });
    }
  }

  async dismissNotificationsIfPresent() {
    if (await this.notificationsModal.isVisible().catch(() => false)) {
      await this.notificationsDismissBtn.first().click().catch(() => { });
    }
  }

  async selectEstado(nombreEstado) {
    await this.selectComboboxOption(this.stateInput, nombreEstado);
  }

  async selectCiudad(nombreCiudad) {
    await this.selectComboboxOption(this.cityInput, nombreCiudad);
  }

  async selectLocation(state, city) {
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await this.selectEstado(state);
    await this.selectCiudad(city);
  }

  async completeDeliverySelection(state, city) {
    const selectedStateText = ((await this.stateInput.inputValue().catch(() => '')) || '').trim();
    const selectedCityText = ((await this.cityInput.inputValue().catch(() => '')) || '').trim();
    const stateAlreadySelected = selectedStateText.includes(state);
    const cityAlreadySelected = selectedCityText.includes(city);

    if (!stateAlreadySelected || !cityAlreadySelected) {
      await this.selectLocation(state, city);
    }

    const selectedDeliveryDateText = await this.getSelectedDeliveryDateText();
    const deliveryDateAlreadySelected = Boolean(
      selectedDeliveryDateText &&
      !DELIVERY_DATE_PLACEHOLDER.test(selectedDeliveryDateText)
    );

    if (!deliveryDateAlreadySelected) {
      await this.selectDeliveryDate();
    }

    await this.clickViewGifts();
  }

  async completeDeliverySelectionIfPresent(state, city, timeout = 4000) {
    const deliverySelectorVisible = await this.stateInput
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);

    if (!deliverySelectorVisible) {
      return false;
    }

    await this.completeDeliverySelection(state, city);
    await expect(this.stateInput).toBeHidden({ timeout: 10000 }).catch(() => {});
    return true;
  }

  async selectDeliveryDate() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const selectedBeforeAttempt = await this.getSelectedDeliveryDateText();
      if (selectedBeforeAttempt && !DELIVERY_DATE_PLACEHOLDER.test(selectedBeforeAttempt)) {
        return;
      }

      const dateSelected = await SelectDate(this.page);
      const selectedDeliveryDateText = await this.getSelectedDeliveryDateText();
      const hasSelectedDate = Boolean(
        selectedDeliveryDateText &&
        !DELIVERY_DATE_PLACEHOLDER.test(selectedDeliveryDateText)
      );

      if (dateSelected || hasSelectedDate) {
        expect(
          selectedDeliveryDateText,
          'The delivery date button should show a selected value after the modal is confirmed'
        ).toBeTruthy();
        expect(selectedDeliveryDateText).not.toMatch(DELIVERY_DATE_PLACEHOLDER);
        return;
      }

      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(300);
    }

    throw new Error('The delivery date could not be selected from the home delivery selector.');
  }

  async getSelectedDeliveryDateText() {
    const deliveryDateButtons = this.page.getByTestId('btn-activator-delivery-block-select');
    const buttonCount = await deliveryDateButtons.count().catch(() => 0);

    if (buttonCount <= 1) {
      return (await this.deliveryDate.textContent())?.trim();
    }

    for (let index = 0; index < buttonCount; index++) {
      const candidate = deliveryDateButtons.nth(index);
      const text = ((await candidate.textContent().catch(() => '')) || '').trim();

      if (text && !DELIVERY_DATE_PLACEHOLDER.test(text)) {
        return text;
      }
    }

    return ((await deliveryDateButtons.first().textContent().catch(() => '')) || '').trim();
  }

  async selectToday(){
    await expect(this.deliveryDate, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 8000 })
    await this.deliveryDate.click()
    await this.page.waitForTimeout(2000)
    
    await expect(this.today, 'The option "Today" is not enabled').toBeEnabled({ timeout: 8000 })
    await this.today.click()
    console.log('Date selected in home "Today"')
  }

  async selectTomorrow(){
    await expect(this.deliveryDate, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.deliveryDate.click()
    
    await expect(this.tomorrow, 'The option "Tomorrow" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.tomorrow.click()
    console.log('Date selected in home "Tomorrow"')
  }

  getCategoryLink(categoryName) {
    return this.page.getByRole('link', { name: categoryName, exact: true }).first();
  }

  isNavigationInterruption(error) {
    const message = String(error?.message || '').toLowerCase();
    return (
      message.includes('interrupted by another navigation') ||
      message.includes('err_aborted') ||
      message.includes('ns_binding_aborted') ||
      message.includes('frame was detached')
    );
  }

  buildCityScopedCategoryUrl(expectedHref, currentUrl) {
    const targetUrl = new URL(expectedHref, currentUrl);
    const current = new URL(currentUrl);
    const cityBaseMatch = current.pathname.match(/^\/florerias-[^/]+\/[^/]+/i);
    if (!cityBaseMatch) {
      return null;
    }

    const mergedParams = new URLSearchParams(targetUrl.search);
    const currentDate = current.searchParams.get('date');
    if (currentDate && !mergedParams.has('date')) {
      mergedParams.set('date', currentDate);
    }

    const mergedQuery = mergedParams.toString();
    return `${targetUrl.origin}${cityBaseMatch[0]}${targetUrl.pathname}${mergedQuery ? `?${mergedQuery}` : ''}`;
  }

  async navigateToCategoryTarget(targetUrl, expectedCategoryPath) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
      } catch (error) {
        if (!this.isNavigationInterruption(error)) {
          throw error;
        }
      }

      await this.page.waitForLoadState('networkidle').catch(() => {});
      if (this.page.url().includes(expectedCategoryPath)) {
        return true;
      }

      await this.page.waitForTimeout(300);
    }

    return this.page.url().includes(expectedCategoryPath);
  }

  async getViewGiftsButton() {
    const buttonInVisibleOverlay = this.page
      .locator('.v-overlay__content:visible')
      .last()
      .getByRole('button', { name: /ver regalos/i })
      .first();

    if (await buttonInVisibleOverlay.isVisible().catch(() => false)) {
      return buttonInVisibleOverlay;
    }

    const viewGiftsButtonByTestId = this.page.getByTestId('btn-searchitems-home-delivery');
    if (await viewGiftsButtonByTestId.isVisible().catch(() => false)) {
      return viewGiftsButtonByTestId;
    }

    return this.page.getByRole('button', { name: /ver regalos/i }).first();
  }

  async goToCategory(categoryName, expectedHref) {
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    const categoryLink = this.getCategoryLink(categoryName);
    const expectedUrl = new URL(expectedHref, this.page.url());
    const expectedCategoryPath = expectedUrl.pathname;

    await expect(categoryLink, `The home category link "${categoryName}" is not visible`).toBeVisible({ timeout: 15000 });
    await expect(categoryLink, `The home category link "${categoryName}" does not point to the expected path`).toHaveAttribute('href', expectedHref);

    await categoryLink.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    await this.page.waitForLoadState('networkidle').catch(() => {});

    if (!this.page.url().includes(expectedCategoryPath)) {
      const defaultTargetOpened = await this.navigateToCategoryTarget(expectedUrl.toString(), expectedCategoryPath);
      if (defaultTargetOpened) {
        return;
      }

      const cityScopedTarget = this.buildCityScopedCategoryUrl(expectedHref, this.page.url());
      if (cityScopedTarget) {
        const cityScopedOpened = await this.navigateToCategoryTarget(cityScopedTarget, expectedCategoryPath);
        if (cityScopedOpened) {
          return;
        }
      }

      throw new Error(
        `Category "${categoryName}" did not reach expected path "${expectedCategoryPath}". Current URL: ${this.page.url()}`
      );
    }
  }

  async clickViewGifts() {
    const viewGiftsButton = await this.getViewGiftsButton();
    await expect(viewGiftsButton, 'The "Ver regalos" button is not visible').toBeVisible({ timeout: 15000 });
    await expect(viewGiftsButton, 'The "Ver regalos" button is not enabled').toBeEnabled({ timeout: 15000 });
    await viewGiftsButton.click();
  }
}

module.exports = { HomePage };
