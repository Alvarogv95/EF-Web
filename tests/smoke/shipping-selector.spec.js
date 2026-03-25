const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../pages/home.page');

test('@smoke User can select state and city', async ({ page }, testInfo) => {
  console.log('BASE_URL (project.use.baseURL):', testInfo.project.use.baseURL);
  const home = new HomePage(page);

  await home.goto();
  await home.selectLocation('Nuevo León', 'Monterrey'); 
  await home.clickViewGifts();
  await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/);
  
});

test('@smoke User can select delivery date from home before viewing gifts', async ({ page }) => {
  const home = new HomePage(page);

  await home.goto();
  await home.selectLocation('Nuevo León', 'Monterrey');
  await home.selectDeliveryDate();

  const selectedDeliveryDate = await home.getSelectedDeliveryDateText();
  await expect(selectedDeliveryDate, 'The delivery date should be selected in the home delivery selector').toBeTruthy();
  expect(selectedDeliveryDate).not.toMatch(/^Fecha de entrega$/i);

  await home.clickViewGifts();
  await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/);
});
