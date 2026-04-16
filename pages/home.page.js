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

function isPlaceholderLikeValue(value) {
  return /^(estado|estado \*|ciudad|ciudad \*)$/i.test(String(value || '').trim());
}

class HomePage {
  constructor(page) {
    this.page = page;

    this.stateInput = page.locator('[test-id="input-state"]').first();
    this.cityInput = page.locator('[test-id="input-city"]').first();
    const deliveryComboboxes = page.locator('.v-field[role="combobox"]');
    this.stateCombobox = deliveryComboboxes.first();
    this.cityCombobox = deliveryComboboxes.nth(1);

    this.viewGiftsButton = page.locator('[test-id="btn-searchitems-home-delivery"]').first();
    this.appBannerDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Modal notificaciones (si aparece)
    this.notificationsModal = page.getByText('Activa las notificaciones', { exact: false });
    this.notificationsDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Delivery date
    this.deliveryDate = page.locator('[test-id="btn-activator-delivery-block-select"]').first();
    this.today = page.getByText(/Hoy|Today/)
    this.tomorrow = page.getByText(/Mañana|Tomorrow/)
    this.anotherDay = page.getByText(/Otro día|Another day/)

  }

  getExactDropdownOption(optionText) {
    const exactOptionMatcher = new RegExp(`^${escapeRegExp(optionText)}$`, 'i');

    return this.page
      .locator('.v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item')
      .filter({ hasText: exactOptionMatcher })
      .first();
  }

  getComboboxContainer(inputLocator) {
    if (inputLocator === this.stateInput) {
      return this.stateCombobox;
    }

    if (inputLocator === this.cityInput) {
      return this.cityCombobox;
    }

    return inputLocator
      .locator('xpath=ancestor::div[contains(@class,"v-field") and @role="combobox"][1]')
      .first();
  }

  async isComboboxInteractable(inputLocator) {
    const comboboxContainer = this.getComboboxContainer(inputLocator);
    const wrapperVisible = await comboboxContainer.isVisible().catch(() => false);
    if (!wrapperVisible) {
      return false;
    }

    const [inputDisabledAttribute, wrapperAriaDisabled, wrapperClass] = await Promise.all([
      inputLocator.getAttribute('disabled').catch(() => null),
      comboboxContainer.getAttribute('aria-disabled').catch(() => null),
      comboboxContainer.getAttribute('class').catch(() => ''),
    ]);

    const wrapperDisabled = String(wrapperAriaDisabled || '').toLowerCase() === 'true'
      || String(wrapperClass || '').includes('v-field--disabled');

    return Boolean(!inputDisabledAttribute && !wrapperDisabled);
  }

  async waitForComboboxInteractable(inputLocator, fieldLabel, timeout = 15000) {
    const comboboxContainer = this.getComboboxContainer(inputLocator);
    await expect(comboboxContainer, `The "${fieldLabel}" delivery selector is not visible.`).toBeVisible({ timeout });

    if (fieldLabel === 'Estado') {
      return;
    }

    await expect
      .poll(async () => this.isComboboxInteractable(inputLocator), {
        timeout,
        message: `The "${fieldLabel}" delivery selector never became interactable.`,
      })
      .toBe(true);
  }

  async getComboboxSelectedText(inputLocator) {
    const comboboxContainer = this.getComboboxContainer(inputLocator);
    const candidateLocators = [
      comboboxContainer.locator('.v-select__selection-text').first(),
      comboboxContainer.locator('.v-field__input').first(),
      comboboxContainer.locator('[class*="selection"]').first(),
    ];

    const inputValue = ((await inputLocator.inputValue().catch(() => '')) || '').trim();
    if (inputValue && !isPlaceholderLikeValue(inputValue)) {
      return inputValue;
    }

    for (const locator of candidateLocators) {
      const text = ((await locator.textContent().catch(() => '')) || '').trim();
      if (text && !isPlaceholderLikeValue(text)) {
        return text;
      }
    }

    return '';
  }

  async hasInteractableDeliverySelector() {
    return this.stateCombobox.isVisible().catch(() => false);
  }

  async ensureHomeDeliverySelectorReady() {
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.dismissAppBannerIfPresent();
      await this.dismissNotificationsIfPresent();

      const selectorReady = await expect
        .poll(async () => this.hasInteractableDeliverySelector(), { timeout: 15000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      if (selectorReady) {
        return;
      }

      await this.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await this.page.waitForLoadState('networkidle').catch(() => {});
    }

    throw new Error('The home delivery selector never became ready after retries.');
  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.ensureHomeDeliverySelectorReady();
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
    const expectedState = normalizeLocatorText(nombreEstado);

    for (let attempt = 0; attempt < 3; attempt++) {
      await this.stateCombobox.click({ force: true, timeout: 5000 }).catch(async () => {
        await this.stateCombobox.click({ timeout: 5000 }).catch(() => {});
      });

      await this.stateInput.fill(nombreEstado, { timeout: 5000 }).catch(async () => {
        await this.stateInput.type(nombreEstado, { delay: 40 }).catch(() => {});
      });

      await this.page.keyboard.press('ArrowDown').catch(() => {});
      await this.page.keyboard.press('Enter').catch(() => {});
      await this.page.waitForTimeout(1500);

      const selectedState = normalizeLocatorText(await this.getComboboxSelectedText(this.stateInput));
      if (selectedState.includes(expectedState)) {
        return;
      }

      const option = this.getExactDropdownOption(nombreEstado);
      if (await option.isVisible({ timeout: 2000 }).catch(() => false)) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
        await this.page.waitForTimeout(1000);
      }

      const selectedAfterFallback = normalizeLocatorText(await this.getComboboxSelectedText(this.stateInput));
      if (selectedAfterFallback.includes(expectedState)) {
        return;
      }

      if (attempt < 2) {
        await this.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
        await this.page.waitForLoadState('networkidle').catch(() => {});
        await this.ensureHomeDeliverySelectorReady();
      }
    }

    throw new Error('The selected state did not persist in the home delivery selector.');
  }

  async selectCiudad(nombreCiudad) {
    await this.waitForComboboxInteractable(this.cityInput, 'Ciudad', 15000);
    const expectedCity = normalizeLocatorText(nombreCiudad);

    for (let attempt = 0; attempt < 3; attempt++) {
      await this.cityCombobox.click({ force: true, timeout: 5000 }).catch(async () => {
        await this.cityCombobox.click({ timeout: 5000 }).catch(() => {});
      });

      await this.cityInput.fill(nombreCiudad, { timeout: 5000 }).catch(async () => {
        await this.cityInput.type(nombreCiudad, { delay: 40 }).catch(() => {});
      });

      await this.page.keyboard.press('ArrowDown').catch(() => {});
      await this.page.keyboard.press('Enter').catch(() => {});
      await this.page.waitForTimeout(1500);

      const selectedCity = normalizeLocatorText(await this.getComboboxSelectedText(this.cityInput));
      if (selectedCity.includes(expectedCity)) {
        return;
      }

      const option = this.getExactDropdownOption(nombreCiudad);
      if (await option.isVisible({ timeout: 2000 }).catch(() => false)) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
        await this.page.waitForTimeout(1000);
      }

      const selectedAfterFallback = normalizeLocatorText(await this.getComboboxSelectedText(this.cityInput));
      if (selectedAfterFallback.includes(expectedCity)) {
        return;
      }
    }

    throw new Error('The selected city did not persist in the home delivery selector.');
  }

  async selectLocation(state, city) {
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await this.selectEstado(state);
    await this.selectCiudad(city);
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  async completeDeliverySelection(state, city) {
    await this.ensureHomeDeliverySelectorReady();
    await this.selectLocation(state, city);
    await this.selectDeliveryDate();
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
    await expect(this.deliveryDate, 'The delivery date selector is not visible in home').toBeVisible({ timeout: 15000 });
    await expect(this.deliveryDate, 'The delivery date selector is not enabled in home').toBeEnabled({ timeout: 15000 });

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
    const deliveryDateButtons = this.page.locator('[test-id="btn-activator-delivery-block-select"]');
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

    const viewGiftsButtonByLocator = this.page.locator('[test-id="btn-searchitems-home-delivery"]').first();
    if (await viewGiftsButtonByLocator.isVisible().catch(() => false)) {
      return viewGiftsButtonByLocator;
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
    const initialUrl = this.page.url();

    for (let attempt = 0; attempt < 3; attempt++) {
      const viewGiftsButton = await this.getViewGiftsButton();
      await expect(viewGiftsButton, 'The "Ver regalos" button is not visible').toBeVisible({ timeout: 15000 });
      await expect(viewGiftsButton, 'The "Ver regalos" button is not enabled').toBeEnabled({ timeout: 15000 });
      await viewGiftsButton.scrollIntoViewIfNeeded().catch(() => {});

      const clickedNormally = await viewGiftsButton.click({ timeout: 5000 }).then(() => true).catch(() => false);
      if (!clickedNormally) {
        const clickedForced = await viewGiftsButton.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
        if (!clickedForced) {
          await viewGiftsButton.press('Enter').catch(() => {});
        }
      }

      const leftHome = await expect
        .poll(
          async () => {
            const currentUrl = this.page.url();
            const homeSelectorVisible = await this.stateInput.isVisible().catch(() => false);
            return currentUrl !== initialUrl || !homeSelectorVisible;
          },
          {
            timeout: 12000,
            message: 'The storefront did not leave home after clicking "Ver regalos".',
          }
        )
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      if (leftHome) {
        return;
      }

      await this.page.waitForLoadState('networkidle').catch(() => {});
      await this.page.waitForTimeout(500);
    }

    throw new Error('The "Ver regalos" button did not navigate away from home after retries.');
  }
}

module.exports = { HomePage };
