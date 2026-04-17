const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const t = require('../../../helpers/storefront.testids');

/**
 * Objetivo:
 * Validar que la zona autenticada de cliente (hub + secciones base)
 * siga accesible después de cambios de frontend/routing/auth.
 *
 * Cobertura de smoke:
 * - /clients (hub de cuenta)
 * - /clients/my-info
 * - /clients/address
 *
 * Nota:
 * Este smoke no valida guardado de formularios; solo disponibilidad de rutas
 * y render de UI crítica para detectar regresiones tempranas.
 */
test.describe('Clients account hub smoke', () => {
  test('@smoke clients hub and core sections should load for authenticated user', async ({ page }) => {
    test.setTimeout(90000);

    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run clients hub smoke.'
    );

    const loginPage = new LoginPage(page);

    await test.step('authenticate user session', async () => {
      await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
      await expect(page.getByTestId(t.auth.userMenuActivator)).toContainText(/hola/i, {
        timeout: 15000,
      });
    });

    await test.step('open /clients and validate account shell', async () => {
      const response = await page.goto('/clients', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'The /clients route should not return server error').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      // Verificamos señales de layout autenticado sin depender de copy exacto.
      const hasAccountShell = await expect
        .poll(async () => {
          const onClientsPath = /\/clients(?:\/)?(?:\?|#|$)/i.test(page.url());
          const menuVisible = await page.getByTestId(t.auth.userMenuActivator).isVisible().catch(() => false);
          const mainVisible = await page.locator('main').first().isVisible().catch(() => false);
          return onClientsPath && menuVisible && mainVisible;
        }, { timeout: 15000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(hasAccountShell, 'Clients hub should render authenticated shell').toBe(true);
    });

    await test.step('open /clients/my-info and validate profile fields shell', async () => {
      const response = await page.goto('/clients/my-info', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'The /clients/my-info route should not return server error').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      const profileUiVisible = await expect
        .poll(async () => {
          const onPath = /\/clients\/my-info(?:\/)?(?:\?|#|$)/i.test(page.url());
          const phoneVisible = await page.getByTestId(t.ui.phone).isVisible().catch(() => false);
          const userMenuVisible = await page.getByTestId(t.auth.userMenuActivator).isVisible().catch(() => false);
          return onPath && userMenuVisible && phoneVisible;
        }, { timeout: 15000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(profileUiVisible, 'My info page should expose profile form shell').toBe(true);
    });

    await test.step('open /clients/address and validate address management shell', async () => {
      const response = await page.goto('/clients/address', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'The /clients/address route should not return server error').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      // No hay test-id estable para este módulo, así que usamos señales robustas:
      // ruta correcta + main renderizado + ausencia de pantallas de error comunes.
      const hasAddressShell = await expect
        .poll(async () => {
          const onPath = /\/clients\/address(?:\/)?(?:\?|#|$)/i.test(page.url());
          const mainVisible = await page.locator('main').first().isVisible().catch(() => false);
          const has404 = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
          const has502 = await page.getByRole('heading', { name: /502 Bad Gateway/i }).isVisible().catch(() => false);
          return onPath && mainVisible && !has404 && !has502;
        }, { timeout: 15000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(hasAddressShell, 'Address page should load without 404/502 errors').toBe(true);
    });
  });
});
