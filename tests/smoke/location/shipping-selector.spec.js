const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const {
  clickViewGiftsFromHome,
  getSelectedHomeDeliveryDateText,
  selectHomeDeliveryDate,
  selectHomeLocation,
} = require('../../helpers/home-shipping-selector.helper');

// Objetivo:
// Validar el flujo de shipping selector en smoke para el modulo de location.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test('@smoke @location @shipping User can select delivery date from home before viewing gifts', async ({ page }) => {
  test.setTimeout(60000);

  const home = new HomePage(page);

  await home.goto();
  await selectHomeLocation(page, 'Nuevo León', 'Monterrey');
  await selectHomeDeliveryDate(page);

  await expect
    .poll(
      async () => (await getSelectedHomeDeliveryDateText(page)) || '',
      { timeout: 15000, message: 'The delivery date should be selected in the home delivery selector' }
    )
    .not.toMatch(/^Fecha de entrega$/i);

  await clickViewGiftsFromHome(page);
  await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/);
});
