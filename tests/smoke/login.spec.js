const { test, expect } = require('@playwright/test');


//POM en construccion jijia 
test('@smoke Login cta local', async ({ page }) => {
  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the UI login smoke.'
  );

  await page.goto('/'); 
  await page.getByRole('button', { name: /abrir el menú/i }).click();
  await page.getByText('Iniciar sesión').click();
  await page.getByRole('textbox', { name: /correo electrónico/i }).fill(process.env.EF_USER);
  await page.getByRole('textbox', { name: /contraseña/i }).fill(process.env.EF_PASS);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
/*await loginPage.login(user, pass);
  await homePage.dismissNotificationsIfPresent(); */
  const userMenuBtn = page.getByRole('button', { name: /botón para abrir el menú de usuario/i });
  await expect(userMenuBtn).toBeVisible();
  await userMenuBtn.click();
  await expect(page.getByText('Cerrar sesión')).toBeVisible();

});
