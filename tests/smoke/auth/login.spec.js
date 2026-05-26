const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de login en smoke para el modulo de auth.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.


//POM en construccion jijia 
test('@smoke @auth @login Login cta local', async ({ page }) => {
  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the UI login smoke.'
  );

  const loginPage = new LoginPage(page);

  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);

  const userMenuBtn = page.getByTestId('user-menu-activator');
  await expect(userMenuBtn, 'User menu should be visible after successful login').toBeVisible({ timeout: 15000 });
  await expect(
    userMenuBtn,
    'Authenticated state should be reflected in the user menu greeting'
  ).toContainText(/hola/i, { timeout: 15000 });

});
