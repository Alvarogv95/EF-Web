const { expect } = require('@playwright/test');
const { SelectDate } = require('../../helpers/DateToday.helper');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

function getStateInput(page) {
  return page.locator('input[test-id="input-state"]:visible').last();
}

function getCityInput(page) {
  return page.locator('input[test-id="input-city"]:visible').last();
}

function getDeliveryDateButton(page) {
  return page.locator('[test-id="btn-activator-delivery-block-select"]:visible').last();
}

function getViewGiftsButton(page) {
  return page.locator('[test-id="btn-searchitems-home-delivery"]:visible').last();
}

async function dismissHomeModals(page) {
  const maybeLater = page.getByRole('button', { name: /Quiz[aá] despu[eé]s/i }).first();
  if (await maybeLater.isVisible().catch(() => false)) {
    await maybeLater.click().catch(() => {});
  }
}

async function waitForHomeShippingSelector(page, { timeout = 20000 } = {}) {
  const stateInput = getStateInput(page);

  await expect(stateInput, 'El selector de Estado no aparecio en home').toBeVisible({ timeout });
  await expect
    .poll(
      async () => {
        const disabled = await stateInput.getAttribute('disabled').catch(() => null);
        return disabled === null && await stateInput.isEnabled().catch(() => false);
      },
      {
        timeout,
        message: 'El selector de Estado en home no quedo habilitado',
      }
    )
    .toBe(true);
}

async function selectComboboxOptionWithKeyboard(input, value) {
  await input.scrollIntoViewIfNeeded().catch(() => {});
  await input.click({ force: true, timeout: 3000 });
  await input.fill(value, { timeout: 5000 }).catch(async () => {
    await input.click({ force: true, timeout: 3000 }).catch(() => {});
    await input.press('Control+A').catch(async () => {
      await input.press('Meta+A').catch(() => {});
    });
    await input.press('Backspace').catch(() => {});
    await input.type(value, { delay: 40 }).catch(() => {});
  });
  await input.page().waitForTimeout(400);
  await input.page().keyboard.press('ArrowDown').catch(() => {});
  await input.page().keyboard.press('Enter').catch(() => {});
  await input.page().waitForTimeout(400);
  await input.page().keyboard.press('Escape').catch(() => {});
}

async function selectHomeLocation(page, state, city) {
  await dismissHomeModals(page);
  await waitForHomeShippingSelector(page);

  const stateInput = getStateInput(page);
  await selectComboboxOptionWithKeyboard(stateInput, state);
  await expect
    .poll(async () => (await stateInput.inputValue().catch(() => '')).trim(), {
      timeout: 10000,
      message: 'El selector de Estado no persistio la opcion elegida',
    })
    .toContain(state);

  const cityInput = getCityInput(page);
  await expect
    .poll(async () => {
      const disabled = await cityInput.getAttribute('disabled').catch(() => null);
      return disabled === null && await cityInput.isEnabled().catch(() => false);
    }, {
      timeout: 10000,
      message: 'El selector de Ciudad no se habilito despues de elegir Estado',
    })
    .toBe(true);

  await selectComboboxOptionWithKeyboard(cityInput, city);
  await expect
    .poll(async () => (await cityInput.inputValue().catch(() => '')).trim(), {
      timeout: 10000,
      message: 'El selector de Ciudad no persistio la opcion elegida',
    })
    .toContain(city);
}

async function selectHomeDeliveryDate(page) {
  await SelectDate(page);
  await expect
    .poll(async () => getSelectedHomeDeliveryDateText(page), {
      timeout: 12000,
      message: 'La fecha de entrega en home no quedo seleccionada',
    })
    .not.toMatch(DELIVERY_DATE_PLACEHOLDER);
}

async function getSelectedHomeDeliveryDateText(page) {
  return ((await getDeliveryDateButton(page).textContent().catch(() => '')) || '').trim();
}

async function clickViewGiftsFromHome(page) {
  const button = getViewGiftsButton(page);
  await expect(button, 'El boton Ver regalos no es visible en home').toBeVisible({ timeout: 15000 });
  await expect(button, 'El boton Ver regalos no esta habilitado en home').toBeEnabled({ timeout: 15000 });
  await button.click({ force: true, timeout: 5000 });
}

module.exports = {
  clickViewGiftsFromHome,
  dismissHomeModals,
  getSelectedHomeDeliveryDateText,
  selectHomeDeliveryDate,
  selectHomeLocation,
  waitForHomeShippingSelector,
};
