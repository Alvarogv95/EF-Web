const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../pages/login.page');


//POM en construccion jijia 
test('@smoke Login cta local', async ({ page }) => {
  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the UI login smoke.'
  );

  const loginPage = new LoginPage(page);

  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);

  const userMenuBtn = page.getByTestId('user-menu-activator');
  await expect(userMenuBtn).toBeVisible();
  await userMenuBtn.click();
  await expect(page.getByText('Cerrar sesión')).toBeVisible();

});
