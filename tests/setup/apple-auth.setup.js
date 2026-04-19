/**
 * Setup: Captura de sesión OAuth con Apple ID
 * ──────────────────────────────────────────────────────────────────────────
 * Este script es INTERACTIVO. Solo se ejecuta localmente en modo headed.
 * NO se debe correr en CI.
 *
 * Requisitos:
 *   - macOS con sesión de iCloud activa (recomendado)
 *   - Cuenta de Apple ID con acceso habilitado para apps de terceros
 *
 * Uso:
 *   npm run auth:setup:apple
 *
 * Flujo:
 *   1. Abre el browser en modo headed
 *   2. Navega al home y abre el formulario de login
 *   3. Hace click en "Continuar con Apple" / "Sign in with Apple"
 *   4. ⏸️  Pausa — el Inspector de Playwright queda abierto
 *   5. El tester completa el OAuth de Apple manualmente en el browser
 *      (puede requerir Touch ID, código de verificación o contraseña de Apple ID)
 *   6. Cuando se muestre "Hola" en el menú → click en "Resume" en el Inspector
 *   7. El script guarda el estado de sesión en playwright/.auth/apple.json
 */

const { test } = require('@playwright/test');
const { LoginPage } = require('../../pages/login.page');
const { SocialLoginPage } = require('../../pages/social-login.page');
const path = require('path');
const fs = require('fs');

const AUTH_FILE = path.join(__dirname, '../../playwright/.auth/apple.json');

test('setup: capturar sesión OAuth de Apple ID', async ({ page }) => {
  test.setTimeout(180000);

  test.skip(!process.env.OAUTH_SETUP, 'Los setups de OAuth son interactivos — usa npm run auth:setup:apple');

  const loginPage = new LoginPage(page);
  const socialPage = new SocialLoginPage(page);

  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  await test.step('navegar al home y abrir el formulario de login', async () => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await loginPage.openUserMenu();
    await loginPage.clickLoginEntry();
    console.log('\n   Formulario de login abierto — buscando botón de Apple...');
  });

  await test.step('click en el botón de Apple ID', async () => {
    await socialPage.clickApple();
    console.log('\n   ▶ Botón de Apple clickeado.');
    console.log('   📋 INSTRUCCIONES:');
    console.log('      1. Completa el login con tu Apple ID en el browser');
    console.log('         (puede pedir Touch ID, código 2FA o contraseña)');
    console.log('      2. Espera a que el menú muestre "Hola ..."');
    console.log('      3. Haz click en "Resume ▶" en el Inspector de Playwright\n');
  });

  await test.step('pausa — completar OAuth manualmente en el browser', async () => {
    await page.pause();
  });

  await test.step('verificar autenticación y guardar estado', async () => {
    await socialPage.expectAuthenticated();
    await page.context().storageState({ path: AUTH_FILE });
    console.log(`\n   ✅ Sesión de Apple ID guardada en: ${AUTH_FILE}`);
    console.log('   ℹ️  Los tests de "social-login-session" usarán este archivo.');
    console.log('   ℹ️  Vuelve a correr este setup cuando la sesión expire.\n');
  });
});
