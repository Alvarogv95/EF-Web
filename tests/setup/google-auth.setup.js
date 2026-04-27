/**
 * Setup: Captura de sesión OAuth con Google
 * ──────────────────────────────────────────────────────────────────────────
 * Este script es INTERACTIVO. Solo se ejecuta localmente en modo headed.
 * NO se debe correr en CI.
 *
 * Uso:
 *   npm run auth:setup:google
 *
 * Flujo:
 *   1. Abre el browser en modo headed
 *   2. Navega al home y abre el formulario de login
 *   3. Hace click en "Continuar con Google"
 *   4. ⏸️  Pausa — el Inspector de Playwright queda abierto
 *   5. El tester completa el OAuth de Google manualmente en el browser
 *   6. Cuando se muestre "Hola" en el menú → click en "Resume" en el Inspector
 *   7. El script guarda el estado de sesión en playwright/.auth/google.json
 *
 * El archivo guardado se reutiliza en los tests de regression de sesión OAuth.
 * Se renueva manualmente corriendo este setup de nuevo cuando la sesión expire.
 */

const { test } = require('@playwright/test');
const { LoginPage } = require('../../pages/login.page');
const { SocialLoginPage } = require('../../pages/social-login.page');
const path = require('path');
const fs = require('fs');

const AUTH_FILE = path.join(__dirname, '../../playwright/.auth/google.json');

test('setup: capturar sesión OAuth de Google', async ({ page }) => {
  test.setTimeout(180000); // 3 minutos para completar el OAuth manualmente

  test.skip(!process.env.OAUTH_SETUP, 'Los setups de OAuth son interactivos — usa npm run auth:setup:google');

  const loginPage = new LoginPage(page);
  const socialPage = new SocialLoginPage(page);

  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  await test.step('navegar al home y abrir el formulario de login', async () => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await loginPage.openUserMenu();
    await loginPage.clickLoginEntry();
    console.log('\n   Formulario de login abierto — buscando botón de Google...');
  });

  await test.step('click en el botón de Google', async () => {
    await socialPage.clickGoogle();
    console.log('\n   ▶ Botón de Google clickeado.');
    console.log('   📋 INSTRUCCIONES:');
    console.log('      1. Completa el login con tu cuenta de Google en el browser');
    console.log('      2. Espera a que el menú muestre "Hola ..."');
    console.log('      3. Haz click en "Resume ▶" en el Inspector de Playwright\n');
  });

  await test.step('pausa — completar OAuth manualmente en el browser', async () => {
    await page.pause();
  });

  await test.step('verificar autenticación y guardar estado', async () => {
    await socialPage.expectAuthenticated();
    await page.context().storageState({ path: AUTH_FILE });
    console.log(`\n   ✅ Sesión de Google guardada en: ${AUTH_FILE}`);
    console.log('   ℹ️  Los tests de "social-login-session" usarán este archivo.');
    console.log('   ℹ️  Vuelve a correr este setup cuando la sesión expire.\n');
  });
});
