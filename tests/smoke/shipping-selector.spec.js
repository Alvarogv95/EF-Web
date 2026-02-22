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