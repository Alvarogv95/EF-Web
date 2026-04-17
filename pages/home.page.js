const { expect } = require('@playwright/test');
const { SelectDate } = require('../helpers/DateToday.helper');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;
const DELIVERY_DATE_BUTTON_TEXT = /fecha de entrega|hoy|ma[ñn]ana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[áa]bado|domingo|\d{1,2}\s+de/i;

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

    this.stateInput = page.getByRole('combobox', { name: /^Estado/i });
    this.cityInput = page.getByRole('combobox', { name: /^Ciudad/i });
    this.viewGiftsButton = page.getByRole('button', { name: /ver regalos/i });
    this.appBannerDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Modal notificaciones (si aparece)
    this.notificationsModal = page.getByText('Activa las notificaciones', { exact: false });
    this.notificationsDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Delivery date
    this.deliveryDate = page.getByRole('button').filter({ hasText: DELIVERY_DATE_BUTTON_TEXT });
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
    return this.getActiveDeliveryLocator(this.stateInput);
  }

  async getActiveCityInput() {
    return this.getActiveDeliveryLocator(this.cityInput);
  }

  async getActiveDeliveryDateButton() {
    return this.getActiveDeliveryLocator(this.deliveryDate);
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
      .locator('.v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item')
      .filter({ hasText: exactOptionMatcher })
      .first();
  }

  getComboboxContainer(inputLocator) {
    return inputLocator
      .locator('xpath=ancestor-or-self::*[contains(@class,"v-field") and @role="combobox"][1]')
      .first();
  }

  async fillComboboxValue(comboboxOrInput, valueToType) {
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

  async ensureLocationSelectionPersisted(state, city) {
    const expectedState = normalizeLocatorText(state);
    const expectedCity = normalizeLocatorText(city);

    for (let attempt = 0; attempt < 2; attempt++) {
      const activeStateInput = await this.getActiveStateInput();
      const activeCityInput = await this.getActiveCityInput();
      const currentState = normalizeLocatorText(await this.getComboboxSelectedText(activeStateInput));
      const currentCity = normalizeLocatorText(await this.getComboboxSelectedText(activeCityInput));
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
      await this.page.waitForLoadState('networkidle').catch(() => {});
    }

    const finalState = normalizeLocatorText(await this.getComboboxSelectedText(await this.getActiveStateInput()));
    const finalCity = normalizeLocatorText(await this.getComboboxSelectedText(await this.getActiveCityInput()));

    expect(finalState, 'The selected state did not persist in the home delivery selector.').toContain(expectedState);
    expect(finalCity, 'The selected city did not persist in the home delivery selector.').toContain(expectedCity);
  }

  async hasInteractableDeliverySelector() {
    const activeStateCombobox = await this.getActiveStateCombobox();
    return activeStateCombobox.isVisible().catch(() => false);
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
      const stateInput = await this.getActiveStateInput();
      const stateCombobox = await this.getActiveStateCombobox();

      await stateCombobox.click({ force: true, timeout: 5000 }).catch(async () => {
        await stateCombobox.click({ timeout: 5000 }).catch(() => {});
      });

      await this.fillComboboxValue(stateInput, nombreEstado);

      const option = this.getExactDropdownOption(nombreEstado);
      const optionVisible = await option.isVisible({ timeout: 3000 }).catch(() => false);

      if (optionVisible) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
      } else {
        await this.page.keyboard.press('ArrowDown').catch(() => {});
        await this.page.keyboard.press('Enter').catch(() => {});
      }

      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.keyboard.press('Tab').catch(() => {});
      await this.page.waitForTimeout(1500);

      const selectedState = normalizeLocatorText(await this.getComboboxSelectedText(stateInput));
      if (selectedState.includes(expectedState)) {
        return;
      }

      if (await option.isVisible({ timeout: 2000 }).catch(() => false)) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
        await this.page.waitForTimeout(1000);
      }

      const selectedAfterFallback = normalizeLocatorText(await this.getComboboxSelectedText(stateInput));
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
    const expectedCity = normalizeLocatorText(nombreCiudad);

    for (let attempt = 0; attempt < 3; attempt++) {
      const cityInput = await this.getActiveCityInput();
      const cityCombobox = await this.getActiveCityCombobox();

      await this.waitForComboboxInteractable(cityInput, 'Ciudad', 15000);

      await cityCombobox.click({ force: true, timeout: 5000 }).catch(async () => {
        await cityCombobox.click({ timeout: 5000 }).catch(() => {});
      });

      await this.fillComboboxValue(cityInput, nombreCiudad);

      const option = this.getExactDropdownOption(nombreCiudad);
      const optionVisible = await option.isVisible({ timeout: 3000 }).catch(() => false);

      if (optionVisible) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
      } else {
        await this.page.keyboard.press('ArrowDown').catch(() => {});
        await this.page.keyboard.press('Enter').catch(() => {});
      }

      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.keyboard.press('Tab').catch(() => {});
      await this.page.waitForTimeout(1500);

      const selectedCity = normalizeLocatorText(await this.getComboboxSelectedText(cityInput));
      if (selectedCity.includes(expectedCity)) {
        return;
      }

      if (await option.isVisible({ timeout: 2000 }).catch(() => false)) {
        await option.click({ force: true, timeout: 5000 }).catch(() => {});
        await this.page.waitForTimeout(1000);
      }

      const selectedAfterFallback = normalizeLocatorText(await this.getComboboxSelectedText(cityInput));
      if (selectedAfterFallback.includes(expectedCity)) {
        return;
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
    await this.page.waitForLoadState('networkidle').catch(() => {});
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
    await expect(deliveryDateButton, 'The delivery date selector is not visible in home').toBeVisible({ timeout: 15000 });
    await expect(deliveryDateButton, 'The delivery date selector is not enabled in home').toBeEnabled({ timeout: 15000 });

    if (this.lastSelectedState && this.lastSelectedCity) {
      await this.ensureLocationSelectionPersisted(this.lastSelectedState, this.lastSelectedCity);
    }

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

      if (this.lastSelectedState && this.lastSelectedCity) {
        await this.ensureLocationSelectionPersisted(this.lastSelectedState, this.lastSelectedCity).catch(() => {});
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

    const viewGiftsButtonByLocator = await this.getActiveDeliveryLocator(this.viewGiftsButton);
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

      await this.page.waitForLoadState('networkidle').catch(() => {});
      await this.page.waitForTimeout(500);
    }

    throw new Error('The "Ver regalos" button did not navigate away from home after retries.');
  }
}

module.exports = { HomePage };
