const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const t = require('../../../helpers/storefront.testids');

// Objetivo:
// Validar el flujo de account hub en smoke para el modulo de clients.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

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
  test('@smoke @clients clients hub and core sections should load for authenticated user', async ({ page }) => {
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

      const hasAccountShell = await expect
        .poll(async () => {
          const onClientsPath = /\/clients(?:\/|$)/i.test(page.url());
          const menuVisible = await page.getByTestId(t.auth.userMenuActivator).isVisible().catch(() => false);
          const asideVisible = await page.locator('aside nav, [role="complementary"] nav').first().isVisible().catch(() => false);
          const pageHeadingVisible = await page.getByRole('heading', { level: 1 }).first().isVisible().catch(() => false);
          return onClientsPath && menuVisible && asideVisible && pageHeadingVisible;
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
          const userMenuVisible = await page.getByTestId(t.auth.userMenuActivator).isVisible().catch(() => false);
          const headingVisible = await page.getByText(/^Mi perfil$/i).first().isVisible().catch(() => false);
          const phoneSectionVisible = await page.getByText(/n[uú]mero de tel[eé]fono/i).first().isVisible().catch(() => false);
          const editCount = await page.getByText(/^Editar$/i).count().catch(() => 0);
          return onPath && userMenuVisible && headingVisible && (phoneSectionVisible || editCount >= 3);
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

      const hasAddressShell = await expect
        .poll(async () => {
          const onPath = /\/clients\/address(?:\/)?(?:\?|#|$)/i.test(page.url());
          const headingVisible = await page.getByText(/^Direcciones de env[ií]o$/i).first().isVisible().catch(() => false);
          const createAddressVisible = await page.getByRole('button', { name: /agregar una nueva direcci[oó]n/i }).first().isVisible().catch(() => false);
          const addressCardsCount = await page.locator('button').filter({ has: page.locator('img') }).count().catch(() => 0);
          const has404 = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
          const has502 = await page.getByRole('heading', { name: /502 Bad Gateway/i }).isVisible().catch(() => false);
          return onPath && headingVisible && (createAddressVisible || addressCardsCount > 0) && !has404 && !has502;
        }, { timeout: 15000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(hasAddressShell, 'Address page should load without 404/502 errors').toBe(true);
    });
  });
});
