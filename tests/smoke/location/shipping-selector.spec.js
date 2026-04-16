const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');

test('@smoke User can select delivery date from home before viewing gifts', async ({ page }) => {
  test.setTimeout(60000);

  const home = new HomePage(page);

  await home.goto();
  await home.selectLocation('Nuevo León', 'Monterrey');
  await home.selectDeliveryDate();

  await expect
    .poll(
      async () => (await home.getSelectedDeliveryDateText()) || '',
      { timeout: 15000, message: 'The delivery date should be selected in the home delivery selector' }
    )
    .not.toMatch(/^Fecha de entrega$/i);

  await home.clickViewGifts();
  await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/);
});
