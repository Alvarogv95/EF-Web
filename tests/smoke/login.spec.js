import { test, expect } from '@playwright/test';


//POM en construccion jijia  
test('@smoke Login cta local', async ({ page }) => {
  await page.goto('/'); 
  await page.getByRole('button', { name: /abrir el menú/i }).click();
  await page.getByText('Iniciar sesión').click();
  await page.getByRole('textbox', { name: /correo electrónico/i }).fill(process.env.EF_USER ?? 'enviafloresQA@mailinator.com');
  await page.getByRole('textbox', { name: /contraseña/i }).fill(process.env.EF_PASS ?? 'Prueba1234.');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
/*await loginPage.login(user, pass);
  await homePage.dismissNotificationsIfPresent(); */
  const userMenuBtn = page.getByRole('button', { name: /botón para abrir el menú de usuario/i });
  await expect(userMenuBtn).toBeVisible();
  await userMenuBtn.click();
  await expect(page.getByText('Cerrar sesión')).toBeVisible();

});

