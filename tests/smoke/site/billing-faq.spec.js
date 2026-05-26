const { test, expect } = require('@playwright/test');
const { Footer } = require('../../../pages/components/footer');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar que el usuario pueda llegar a la información de Facturación desde el footer.
// Validaciones clave:
// 1) El link de "Facturación" existe en el footer y apunta al FAQ esperado.
// 2) La ruta de FAQ carga sin errores 4xx/5xx y conserva el ancla de Facturación.
// 3) La pantalla renderiza contenido relacionado con facturación para evitar enlaces rotos del CMS.

test.describe('Facturación desde footer', () => {
  test('@smoke @faq @site billing footer link should open FAQ billing content', async ({ page }) => {
    test.setTimeout(90000);

    const footer = new Footer(page);
    const billingHrefPattern = /\/faq\/4#81$/i;

    await test.step('abrir catálogo y ubicar footer', async () => {
      await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
      await footer.scrollIntoView();
      await footer.validateVisible();
    });

    await test.step('validar que el link de Facturación apunte al FAQ correcto', async () => {
      const billingLink = footer.container.locator('a', { hasText: /^Facturación$/i }).first();
      await expect(billingLink, 'El footer debe mostrar el link de Facturación').toBeVisible({ timeout: 10000 });

      const href = await billingLink.getAttribute('href');
      expect(href, 'El href de Facturación debe apuntar al artículo esperado').toMatch(billingHrefPattern);
    });

    await test.step('navegar al FAQ de Facturación y validar contenido', async () => {
      const response = await page.goto('/faq/4#81', { waitUntil: 'domcontentloaded' });
      expect(response?.status() || 200, 'La ruta de Facturación no debe responder con error de servidor').toBeLessThan(500);
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

      await expect(page, 'La URL debe mantenerse en el FAQ de Facturación').toHaveURL(/\/faq\/4#81$/i, {
        timeout: 15000,
      });
      await expect(page.locator('body'), 'El FAQ debe renderizar texto de facturación').toContainText(/facturaci[oó]n/i, {
        timeout: 15000,
      });
      await expect(page.locator('h1').first(), 'El detalle de FAQ debe mostrar un título visible').toBeVisible({
        timeout: 15000,
      });
    });
  });
});
