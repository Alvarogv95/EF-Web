const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');
const t = require('../helpers/storefront.testids');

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
    this.lastSelectedState = '';
    this.lastSelectedCity = '';

    this.stateInput = page.getByTestId(t.delivery.state);
    this.cityInput = page.getByTestId(t.delivery.city);
    this.viewGiftsButton = page.getByTestId(t.delivery.searchItemsHome);
    this.appBannerDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Modal notificaciones (si aparece)
    this.notificationsModal = page.getByText('Activa las notificaciones', { exact: false });
    this.notificationsDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Delivery date
    this.deliveryDate = page.getByTestId(t.delivery.deliveryBlockActivator);
    this.today = page.getByText(/Hoy|Today/)
    this.tomorrow = page.getByText(/Mañana|Tomorrow/)
    this.anotherDay = page.getByText(/Otro día|Another day/)

  }

  async getActiveDeliveryLocator(locatorCollection) {
    const count = await locatorCollection.count().catch(() => 0);
    let bestCandidateIndex = -1;
    let bestZIndex = Number.NEGATIVE_INFINITY;
    let bestTop = Number.POSITIVE_INFINITY;

    for (let index = 0; index < count; index++) {
      const candidate = locatorCollection.nth(index);
      const candidateMetrics = await candidate
        .evaluate((element) => {
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          const visible = style.display !== 'none'
            && style.visibility !== 'hidden'
            && rect.width > 0
            && rect.height > 0;

          return {
            visible,
            top: rect.top,
            zIndex: Number.parseInt(style.zIndex || '0', 10) || 0,
          };
        })
        .catch(() => ({ visible: false, top: Number.POSITIVE_INFINITY, zIndex: 0 }));

      if (!candidateMetrics.visible) {
        continue;
      }

      const isBetterCandidate = candidateMetrics.zIndex > bestZIndex
        || (candidateMetrics.zIndex === bestZIndex && candidateMetrics.top < bestTop)
        || (
          candidateMetrics.zIndex === bestZIndex
          && candidateMetrics.top === bestTop
          && index > bestCandidateIndex
        );

      if (isBetterCandidate) {
        bestCandidateIndex = index;
        bestZIndex = candidateMetrics.zIndex;
        bestTop = candidateMetrics.top;
      }
    }

    if (bestCandidateIndex >= 0) {
      return locatorCollection.nth(bestCandidateIndex);
    }

    return locatorCollection.first();
  }

  async getActiveStateInput() {
    const visibleStateInputs = this.page.locator(`input[test-id="${t.delivery.state}"]:visible`);
    const visibleStateCount = await visibleStateInputs.count().catch(() => 0);
    if (visibleStateCount > 0) {
      return visibleStateInputs.nth(visibleStateCount - 1);
    }
    return this.getActiveDeliveryLocator(this.stateInput);
  }

  async getActiveCityInput() {
    const visibleCityInputs = this.page.locator(`input[test-id="${t.delivery.city}"]:visible`);
    const visibleCityCount = await visibleCityInputs.count().catch(() => 0);
    if (visibleCityCount > 0) {
      return visibleCityInputs.nth(visibleCityCount - 1);
    }
    return this.getActiveDeliveryLocator(this.cityInput);
  }

  async getActiveDeliveryDateButton() {
    const visibleDeliveryDateButton = this.page.locator(`[test-id="${t.delivery.deliveryBlockActivator}"]:visible`).first();
    if (await visibleDeliveryDateButton.isVisible().catch(() => false)) {
      return visibleDeliveryDateButton;
    }
    return this.getActiveDeliveryLocator(this.deliveryDate);
  }

  async getVisibleHomeInputByTestId(testId) {
    const visibleInputs = this.page.locator(`input[test-id="${testId}"]:visible`);
    const visibleCount = await visibleInputs.count().catch(() => 0);

    if (visibleCount > 0) {
      return visibleInputs.nth(visibleCount - 1);
    }

    const allInputs = this.page.locator(`input[test-id="${testId}"]`);
    const totalCount = await allInputs.count().catch(() => 0);
    if (totalCount > 0) {
      return allInputs.nth(totalCount - 1);
    }

    return allInputs.first();
  }

  async waitForStorefrontSettled(timeout = 4000) {
    await this.page.waitForLoadState('domcontentloaded', { timeout: Math.min(timeout, 2000) }).catch(() => {});
    await this.page.waitForLoadState('networkidle', { timeout }).catch(() => {});
  }

  getVisibleOverlay() {
    return this.page.locator('.v-overlay__content:visible').last();
  }

  async openComboboxOptions(inputLocator, comboboxContainer) {
    const focusAttempts = [
      async () => {
        await inputLocator.scrollIntoViewIfNeeded().catch(() => {});
        await inputLocator.click({ force: true, timeout: 1200 }).catch(() => {});
      },
      async () => {
        await inputLocator.evaluate((element) => {
          element.focus();
          element.click();
        }).catch(() => {});
      },
      async () => {
        await comboboxContainer.click({ force: true, timeout: 1200 }).catch(() => {});
      },
      async () => {
        const appendIcon = comboboxContainer
          .locator('.v-field__append-inner, .v-input__append, .v-icon, [class*="append"]')
          .last();

        if (await appendIcon.isVisible().catch(() => false)) {
          await appendIcon.click({ force: true, timeout: 1200 }).catch(() => {});
        }
      },
      async () => {
        await this.page.keyboard.press('ArrowDown').catch(() => {});
      },
    ];

    for (const focusAttempt of focusAttempts) {
      await focusAttempt();

      const expanded = String(await inputLocator.getAttribute('aria-expanded').catch(() => 'false')).toLowerCase() === 'true';
      if (expanded) {
        break;
      }

      await this.page.waitForTimeout(150).catch(() => {});
    }

    return this.getVisibleOverlay();
  }

  async getActiveStateCombobox() {
    const activeStateInput = await this.getActiveStateInput();
    return this.getComboboxContainer(activeStateInput);
  }

  async getActiveCityCombobox() {
    const activeCityInput = await this.getActiveCityInput();
    return this.getComboboxContainer(activeCityInput);
  }

  getExactDropdownOption(optionText) {
    const exactOptionMatcher = new RegExp(`^${escapeRegExp(optionText)}$`, 'i');

    return this.page
      .locator('.v-overlay__content:visible .v-list-item-title, .v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item')
      .filter({ hasText: exactOptionMatcher })
      .first();
  }

  getComboboxContainer(inputLocator) {
    return inputLocator
      .locator('xpath=ancestor-or-self::*[contains(@class,"v-field") and @role="combobox"][1]')
      .first();
  }

  async fillComboboxValue(comboboxOrInput, valueToType) {
    const isDirectInput = await comboboxOrInput
      .evaluate((element) => element.tagName === 'INPUT')
      .catch(() => false);

    if (isDirectInput) {
      await comboboxOrInput.fill(valueToType, { timeout: 5000 }).catch(async () => {
        await comboboxOrInput.click({ force: true, timeout: 3000 }).catch(() => {});
        await comboboxOrInput.press('Control+A').catch(async () => {
          await comboboxOrInput.press('Meta+A').catch(() => {});
        });
        await comboboxOrInput.press('Backspace').catch(() => {});
        await comboboxOrInput.type(valueToType, { delay: 40 }).catch(() => {});
      });
      return;
    }

    const editableInput = comboboxOrInput.locator('input').last();
    const inputVisible = await editableInput.isVisible().catch(() => false);

    if (inputVisible) {
      await editableInput.fill(valueToType, { timeout: 5000 }).catch(async () => {
        await editableInput.click({ force: true, timeout: 5000 }).catch(() => {});
        await editableInput.press('Control+A').catch(async () => {
          await editableInput.press('Meta+A').catch(() => {});
        });
        await editableInput.press('Backspace').catch(() => {});
        await editableInput.type(valueToType, { delay: 40 }).catch(() => {});
      });
      return;
    }

    await comboboxOrInput.click({ force: true, timeout: 5000 }).catch(() => {});
    await this.page.keyboard.press('Control+A').catch(async () => {
      await this.page.keyboard.press('Meta+A').catch(() => {});
    });
    await this.page.keyboard.press('Backspace').catch(() => {});
    await this.page.keyboard.type(valueToType, { delay: 40 }).catch(() => {});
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
    const visibleContainerLines = ((await comboboxContainer.evaluate((node) => node.innerText || node.textContent || '').catch(() => '')) || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of visibleContainerLines) {
      if (!isPlaceholderLikeValue(line)) {
        return line;
      }
    }

    const candidateLocators = [
      comboboxContainer.locator('.v-select__selection-text').first(),
      comboboxContainer.locator('.v-field__input').first(),
      comboboxContainer.locator('[class*="selection"]').first(),
    ];

    for (const locator of candidateLocators) {
      const text = ((await locator.textContent().catch(() => '')) || '').trim();
      if (text && !isPlaceholderLikeValue(text)) {
        return text;
      }
    }

    return '';
  }

  async getSelectedComboboxValue(inputLocator) {
    const directInputValue = await inputLocator.inputValue().catch(() => '');
    const normalizedDirectValue = String(directInputValue || '').trim();

    if (normalizedDirectValue && !isPlaceholderLikeValue(normalizedDirectValue)) {
      return normalizedDirectValue;
    }

    return this.getComboboxSelectedText(inputLocator);
  }

  async ensureLocationSelectionPersisted(state, city) {
    const expectedState = normalizeLocatorText(state);
    const expectedCity = normalizeLocatorText(city);

    for (let attempt = 0; attempt < 1; attempt++) {
      const activeStateInput = await this.getActiveStateInput();
      const activeCityInput = await this.getActiveCityInput();
      const currentState = normalizeLocatorText(await this.getSelectedComboboxValue(activeStateInput));
      const currentCity = normalizeLocatorText(await this.getSelectedComboboxValue(activeCityInput));
      const stateOk = currentState.includes(expectedState);
      const cityOk = currentCity.includes(expectedCity);

      if (stateOk && cityOk) {
        return;
      }

      if (!stateOk) {
        await this.selectEstado(state);
      }

      if (!cityOk) {
        await this.selectCiudad(city);
      }

      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(500);
      await this.waitForStorefrontSettled(3000);
    }

    const finalState = normalizeLocatorText(await this.getSelectedComboboxValue(await this.getActiveStateInput()));
    const finalCity = normalizeLocatorText(await this.getSelectedComboboxValue(await this.getActiveCityInput()));

    expect(finalState, 'The selected state did not persist in the home delivery selector.').toContain(expectedState);
    expect(finalCity, 'The selected city did not persist in the home delivery selector.').toContain(expectedCity);
  }

  async hasInteractableDeliverySelector() {
    const activeStateInput = await this.getActiveStateInput();
    return this.isComboboxInteractable(activeStateInput);
  }

  async ensureHomeDeliverySelectorReady() {
    for (let attempt = 0; attempt < 2; attempt++) {
      await this.dismissAppBannerIfPresent();
      await this.dismissNotificationsIfPresent();

      const selectorReady = await expect
        .poll(async () => this.hasInteractableDeliverySelector(), { timeout: 8000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      if (selectorReady) {
        return;
      }

      // Cap the reload to 8s so that 3 failed inner attempts stay well within budget.
      await this.page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
      await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    }

    throw new Error('The home delivery selector never became ready after retries.');
  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await this.waitForStorefrontSettled(4000);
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

    // Single attempt — caller (selectLocation / completeDeliverySelection outer loop) retries.
    const stateInput = await this.getVisibleHomeInputByTestId(t.delivery.state);
    await expect(stateInput, 'The "Estado" combobox is not visible in home.').toBeVisible({ timeout: 5000 });
    await this.waitForComboboxInteractable(stateInput, 'Estado', 5000);

    const selectedBeforeAttempt = normalizeLocatorText(await this.getSelectedComboboxValue(stateInput));
    if (selectedBeforeAttempt.includes(expectedState)) {
      return;
    }

    await stateInput.scrollIntoViewIfNeeded().catch(() => {});
    await stateInput.click({ force: true, timeout: 3000 }).catch(() => {});
    await this.fillComboboxValue(stateInput, nombreEstado);
    await this.page.waitForTimeout(500).catch(() => {});
    await this.page.keyboard.press('ArrowDown').catch(() => {});
    await this.page.keyboard.press('Enter').catch(() => {});

    await this.page.waitForTimeout(500).catch(() => {});
    await this.page.keyboard.press('Escape').catch(() => {});
    await this.page.keyboard.press('Tab').catch(() => {});
    await this.waitForStorefrontSettled(1500);

    const selectedState = normalizeLocatorText(await this.getSelectedComboboxValue(stateInput));
    if (selectedState.includes(expectedState)) {
      return;
    }

    throw new Error('The selected state did not persist in the home delivery selector.');
  }

  async selectCiudad(nombreCiudad) {
    const expectedCity = normalizeLocatorText(nombreCiudad);

    for (let attempt = 0; attempt < 2; attempt++) {
      const cityInput = await this.getVisibleHomeInputByTestId(t.delivery.city);
      await expect(cityInput, 'The "Ciudad" combobox is not visible in home.').toBeVisible({ timeout: 8000 });

      await this.waitForComboboxInteractable(cityInput, 'Ciudad', 8000);

      const selectedBeforeAttempt = normalizeLocatorText(await this.getSelectedComboboxValue(cityInput));
      if (selectedBeforeAttempt.includes(expectedCity)) {
        return;
      }

      await cityInput.scrollIntoViewIfNeeded().catch(() => {});
      await cityInput.click({ force: true, timeout: 3000 }).catch(() => {});
      await this.fillComboboxValue(cityInput, nombreCiudad);
      await this.page.waitForTimeout(500);
      await this.page.keyboard.press('ArrowDown').catch(() => {});
      await this.page.keyboard.press('Enter').catch(() => {});

      await this.page.waitForTimeout(500);
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.keyboard.press('Tab').catch(() => {});
      await this.waitForStorefrontSettled(3000);

      const selectedCity = normalizeLocatorText(await this.getSelectedComboboxValue(cityInput));
      if (selectedCity.includes(expectedCity)) {
        return;
      }

      const selectedAfterFallback = normalizeLocatorText(await this.getSelectedComboboxValue(cityInput));
      if (selectedAfterFallback.includes(expectedCity)) {
        return;
      }

      if (attempt < 2) {
        await this.page.waitForTimeout(600);
      }
    }

    throw new Error('The selected city did not persist in the home delivery selector.');
  }

  async selectLocation(state, city) {
    this.lastSelectedState = state;
    this.lastSelectedCity = city;

    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await this.selectEstado(state);
    await this.selectCiudad(city);
    await this.ensureLocationSelectionPersisted(state, city);
    await this.waitForStorefrontSettled(3000);
  }

  async completeDeliverySelection(state, city) {
    await this.ensureHomeDeliverySelectorReady();
    await this.selectLocation(state, city);
    await this.selectDeliveryDate();
    await this.clickViewGifts();
  }

  async completeDeliverySelectionIfPresent(state, city, timeout = 4000) {
    const activeStateInput = await this.getActiveStateInput();
    const deliverySelectorVisible = await activeStateInput
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);

    if (!deliverySelectorVisible) {
      return false;
    }

    await this.completeDeliverySelection(state, city);
    await expect(await this.getActiveStateInput()).toBeHidden({ timeout: 10000 }).catch(() => {});
    return true;
  }

  async selectDeliveryDate() {
    const deliveryDateButton = await this.getActiveDeliveryDateButton();
    await expect(deliveryDateButton, 'The delivery date selector is not visible in home').toBeVisible({ timeout: 8000 });
    await expect(deliveryDateButton, 'The delivery date selector is not enabled in home').toBeEnabled({ timeout: 8000 });

    // Note: ensureLocationSelectionPersisted intentionally removed here — it was being called
    // up to 4 times total (pre-loop + each failed iteration), causing 30-128s budget overruns.
    // The caller (selectLocation) already runs ensureLocationSelectionPersisted once, which is enough.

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
    const deliveryDateButtons = this.deliveryDate;
    const buttonCount = await deliveryDateButtons.count().catch(() => 0);

    if (buttonCount <= 1) {
      return ((await (await this.getActiveDeliveryDateButton()).textContent().catch(() => '')) || '').trim();
    }

    for (let index = 0; index < buttonCount; index++) {
      const candidate = deliveryDateButtons.nth(index);
      const text = ((await candidate.textContent().catch(() => '')) || '').trim();

      if (text && !DELIVERY_DATE_PLACEHOLDER.test(text)) {
        return text;
      }
    }

    return ((await (await this.getActiveDeliveryDateButton()).textContent().catch(() => '')) || '').trim();
  }

  async selectToday(){
    const deliveryDateButton = await this.getActiveDeliveryDateButton();
    await expect(deliveryDateButton, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 8000 })
    await deliveryDateButton.click()
    await this.page.waitForTimeout(2000)
    
    await expect(this.today, 'The option "Today" is not enabled').toBeEnabled({ timeout: 8000 })
    await this.today.click()
    console.log('Date selected in home "Today"')
  }

  async selectTomorrow(){
    const deliveryDateButton = await this.getActiveDeliveryDateButton();
    await expect(deliveryDateButton, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 5000 })
    await deliveryDateButton.click()
    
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

      await this.page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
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
      .getByTestId(t.delivery.searchItemsHome)
      .first();

    if (await buttonInVisibleOverlay.isVisible().catch(() => false)) {
      return buttonInVisibleOverlay;
    }

    const viewGiftsButtonByLocator = await this.getActiveDeliveryLocator(this.viewGiftsButton);
    if (await viewGiftsButtonByLocator.isVisible().catch(() => false)) {
      return viewGiftsButtonByLocator;
    }

    return this.page.getByTestId(t.delivery.searchItemsHome).first();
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
    await this.page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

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

    for (let attempt = 0; attempt < 1; attempt++) {
      const viewGiftsButton = await this.getViewGiftsButton();
      await expect(viewGiftsButton, 'The "Ver regalos" button is not visible').toBeVisible({ timeout: 5000 });
      await expect(viewGiftsButton, 'The "Ver regalos" button is not enabled').toBeEnabled({ timeout: 5000 });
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
            const homeSelectorVisible = await this.stateInput
              .evaluateAll((elements) => elements.some((element) => {
                const style = window.getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return style.display !== 'none'
                  && style.visibility !== 'hidden'
                  && rect.width > 0
                  && rect.height > 0;
              }))
              .catch(() => false);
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

      await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await this.page.waitForTimeout(500);
    }

    throw new Error('The "Ver regalos" button did not navigate away from home after retries.');
  }
}

module.exports = { HomePage };
