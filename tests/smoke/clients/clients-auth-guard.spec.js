const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de clients auth guard en smoke para el modulo de clients.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Verificar que rutas protegidas de /clients estén resguardadas cuando el usuario
 * NO tiene sesión activa.
 *
 * Criterio de éxito:
 * - La app NO debe dejar acceder libremente al contenido protegido.
 * - Debe redirigir a un flujo de autenticación (home/login) o mostrar UI de login.
 * - Nunca debe caer en error hard (404/502) al intentar proteger la ruta.
 */
const PROTECTED_CLIENTS_PATHS = [
  '/clients',
  '/clients/my-info',
  '/clients/address',
  '/clients/orders',
  '/clients/coupons',
  '/clients/rewards',
  '/clients/reminders',
];

function isHardErrorVisible(page) {
  return Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]).then(([has404, has502]) => has404 || has502);
}

test.describe('Clients auth guard smoke', () => {
  for (const targetPath of PROTECTED_CLIENTS_PATHS) {
    test(`@smoke @clients guest should not access protected route ${targetPath}`, async ({ page }) => {
      test.setTimeout(60000);
      const loginPage = new LoginPage(page);

      await test.step('ensure guest session before visiting protected route', async () => {
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle').catch(() => {});

        // Si por cualquier motivo hay sesión activa en este browser context, cerrarla.
        const alreadyAuthenticated = await page
          .getByTestId('user-menu-activator')
          .textContent()
          .then((text) => /hola/i.test(String(text || '')))
          .catch(() => false);

        if (alreadyAuthenticated) {
          await loginPage.logout().catch(() => {});
        }
        await loginPage.expectGuestSession();
      });

      await test.step('open protected route as guest', async () => {
        const response = await page.goto(targetPath, { waitUntil: 'domcontentloaded' });
        expect(
          response?.status(),
          `Protected route ${targetPath} should not return server-side 5xx`
        ).toBeLessThan(500);
        await page.waitForLoadState('networkidle').catch(() => {});
      });

      await test.step('validate route is guarded (redirect/login UI) and not hard error', async () => {
        const hardError = await isHardErrorVisible(page);
        expect(hardError, `Auth guard flow for ${targetPath} should not end in 404/502`).toBe(false);

        const urlAfter = page.url();
        const stayedInProtectedPath = new RegExp(`^https?://[^/]+${targetPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[?#].*)?$`, 'i').test(urlAfter);
        const loginEntryVisible = await loginPage
          .getLoginEntry()
          .then((entry) => entry.isVisible().catch(() => false))
          .catch(() => false);
        const hasLoginSignals = await Promise.all([
          page.getByText(/iniciar sesi[oó]n/i).first().isVisible().catch(() => false),
          page.getByText(/correo electr[oó]nico/i).first().isVisible().catch(() => false),
          loginEntryVisible,
        ]).then((signals) => signals.some(Boolean));

        // Éxito cuando:
        // A) redirige fuera de /clients/*, o
        // B) permanece en ruta pero mostrando UI clara de login/guest guard.
        const guarded = !stayedInProtectedPath || hasLoginSignals;
        expect(
          guarded,
          `Route ${targetPath} appears unguarded for guest user. URL: ${urlAfter}`
        ).toBe(true);
      });
    });
  }
});
