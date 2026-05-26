const { test } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar que un usuario autenticado pueda cerrar sesion
// y que la UI regrese al estado de invitado.
// Validaciones clave:
// 1) Login exitoso con credenciales QA.
// 2) Accion de "Cerrar sesion".
// 3) Presencia del entry "Iniciar sesion" como evidencia de sesion invitado.
test('@smoke @auth @logout authenticated user can logout and return to guest session', async ({ page }) => {
  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the logout smoke.'
  );

  const loginPage = new LoginPage(page);

  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
  await loginPage.logout();
  await loginPage.expectGuestSession();
});
