/**
 * Regression: Sesión OAuth con proveedores sociales (storageState)
 * ──────────────────────────────────────────────────────────────────────────
 * Objetivo:
 * Verificar que una sesión iniciada con Google, Facebook o Apple ID:
 *   1) Se restaura correctamente al cargar la app (storageState inyectado por Playwright)
 *   2) Persiste a través de navegaciones internas
 *   3) Permite el logout limpio (sesión invitado tras cerrar sesión)
 *
 * Pre-requisito:
 *   Correr los scripts de setup UNA VEZ antes de ejecutar estos tests:
 *     npm run auth:setup:google    → genera playwright/.auth/google.json
 *     npm run auth:setup:facebook  → genera playwright/.auth/facebook.json
 *     npm run auth:setup:apple     → genera playwright/.auth/apple.json
 *
 *   Si el archivo de estado no existe, el test se SKIPEA con un mensaje claro.
 *   Renovar el estado cuando la sesión expire (tokens de OAuth duran días/semanas).
 *
 * ─── Importante ────────────────────────────────────────────────────────────
 * Estos tests NO prueban el flujo completo de OAuth (eso lo testea cada provider).
 * Prueban que la APP acepta y mantiene correctamente la sesión recibida del provider.
 */

const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const fs = require('fs');
const path = require('path');

const AUTH_DIR = path.join(__dirname, '../../../playwright/.auth');
const GOOGLE_AUTH   = path.join(AUTH_DIR, 'google.json');
const FACEBOOK_AUTH = path.join(AUTH_DIR, 'facebook.json');
const APPLE_AUTH    = path.join(AUTH_DIR, 'apple.json');

// ── Helper: función para generar los tests de un provider ──────────────────
// Evita duplicar la misma lógica para Google, Facebook y Apple.
function buildProviderSuite(providerName, authFile) {
  test.describe(`Auth — Sesión OAuth con ${providerName}`, () => {
    // Cargar storageState solo si el archivo existe (evita error de Playwright
    // al intentar leer un archivo inexistente antes de correr el test)
    if (fs.existsSync(authFile)) {
      test.use({ storageState: authFile });
    }

    test(
      `@regression ${providerName.toLowerCase()} oauth session should restore and allow logout`,
      async ({ page }) => {
        test.setTimeout(90000);

        // Skip si el archivo de estado no fue generado todavía
        test.skip(
          !fs.existsSync(authFile),
          `Estado de ${providerName} no encontrado. Corre: npm run auth:setup:${providerName.toLowerCase()}`
        );

        const loginPage = new LoginPage(page);

        // ── Paso 1: Cargar la app con la sesión inyectada ──────────────────
        await test.step(`load home with stored ${providerName} session`, async () => {
          await page.goto('/', { waitUntil: 'domcontentloaded' });
          await page.waitForLoadState('networkidle').catch(() => {});
          console.log(`   Sesión de ${providerName} inyectada — verificando estado...`);
        });

        // ── Paso 2: Verificar que la sesión se restauró correctamente ──────
        await test.step('verify session is restored (menu shows "Hola")', async () => {
          const menuActivator = page.getByTestId('user-menu-activator');
          await expect(
            menuActivator,
            `El menú debería mostrar "Hola" con la sesión restaurada de ${providerName}`
          ).toContainText(/hola/i, { timeout: 15000 });

          const menuText = await menuActivator.textContent().catch(() => '');
          console.log(`   ✅ Sesión restaurada: "${menuText.trim()}"`);
        });

        // ── Paso 3: Verificar persistencia a través de navegación ──────────
        await test.step('verify session persists after internal navigation', async () => {
          await page.goto('/catalogo', { waitUntil: 'domcontentloaded' }).catch(() => {});
          await page.waitForLoadState('networkidle').catch(() => {});

          const menuActivator = page.getByTestId('user-menu-activator');
          const text = ((await menuActivator.textContent().catch(() => '')) || '').toLowerCase();

          expect(
            text,
            `La sesión de ${providerName} debería persistir tras navegar al catálogo`
          ).toContain('hola');

          console.log('   ✅ Sesión persistente después de navegar al catálogo');
        });

        // ── Paso 4: Logout y verificar sesión invitado ─────────────────────
        await test.step('logout and verify guest session', async () => {
          await page.goto('/', { waitUntil: 'domcontentloaded' }).catch(() => {});
          await page.waitForLoadState('networkidle').catch(() => {});

          await loginPage.logout();
          await loginPage.expectGuestSession();

          console.log(`   ✅ Logout exitoso desde sesión ${providerName} — sesión invitado confirmada`);
        });

        // ── Paso 5: Sin dialogs de error ───────────────────────────────────
        await test.step('validate no error dialogs after full cycle', async () => {
          const errorVisible = await page
            .getByRole('dialog')
            .filter({ hasText: /error|algo salió mal|no encontramos/i })
            .isVisible({ timeout: 2000 })
            .catch(() => false);

          expect(
            errorVisible,
            `No debería haber dialogs de error tras el ciclo completo con ${providerName}`
          ).toBe(false);

          console.log(`   ✅ Ciclo completo sin errores: sesión ${providerName} → logout`);
        });
      }
    );
  });
}

// ── Suites por provider ────────────────────────────────────────────────────
buildProviderSuite('Google',   GOOGLE_AUTH);
buildProviderSuite('Facebook', FACEBOOK_AUTH);
buildProviderSuite('Apple',    APPLE_AUTH);
