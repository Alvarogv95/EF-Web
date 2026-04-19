/**
 * Setup: Captura de sesión OAuth con Facebook
 * ──────────────────────────────────────────────────────────────────────────
 * Este script es INTERACTIVO. Solo se ejecuta localmente en modo headed.
 * NO se debe correr en CI.
 *
 * Uso:
 *   npm run auth:setup:facebook
 *
 * Flujo:
 *   1. Abre el browser en modo headed
 *   2. Navega al home y abre el formulario de login
 *   3. Hace click en "Continuar con Facebook"
 *   4. ⏸️  Pausa — el Inspector de Playwright queda abierto
 *   5. El tester completa el OAuth de Facebook manualmente en el browser
 *   6. Cuando se muestre "Hola" en el menú → click en "Resume" en el Inspector
 *   7. El script guarda el estado de sesión en playwright/.auth/facebook.json
 */

const { test } = require('@playwright/test');
const { LoginPage } = require('../../pages/login.page');
const { SocialLoginPage } = require('../../pages/social-login.page');
const path = require('path');
const fs = require('fs');

const AUTH_FILE = path.join(__dirname, '../../playwright/.auth/facebook.json');

test('setup: capturar sesión OAuth de Facebook', async ({ page }) => {
  test.setTimeout(180000);

  test.skip(!process.env.OAUTH_SETUP, 'Los setups de OAuth son interactivos — usa npm run auth:setup:facebook');

  const loginPage = new LoginPage(page);
  const socialPage = new SocialLoginPage(page);

  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  await test.step('navegar al home y abrir el formulario de login', async () => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await loginPage.openUserMenu();
    await loginPage.clickLoginEntry();
    console.log('\n   Formulario de login abierto — buscando botón de Facebook...');
  });

  await test.step('click en el botón de Facebook', async () => {
    await socialPage.clickFacebook();
    console.log('\n   ▶ Botón de Facebook clickeado.');
    console.log('   📋 INSTRUCCIONES:');
    console.log('      1. Completa el login con tu cuenta de Facebook en el browser');
    console.log('      2. Espera a que el menú muestre "Hola ..."');
    console.log('      3. Haz click en "Resume ▶" en el Inspector de Playwright\n');
  });

  await test.step('pausa — completar OAuth manualmente en el browser', async () => {
    await page.pause();
  });

  await test.step('verificar autenticación y guardar estado', async () => {
    await socialPage.expectAuthenticated();
    await page.context().storageState({ path: AUTH_FILE });
    console.log(`\n   ✅ Sesión de Facebook guardada en: ${AUTH_FILE}`);
    console.log('   ℹ️  Los tests de "social-login-session" usarán este archivo.');
    console.log('   ℹ️  Vuelve a correr este setup cuando la sesión expire.\n');
  });
});
