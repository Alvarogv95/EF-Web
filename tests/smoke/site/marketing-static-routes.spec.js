const { test, expect } = require('@playwright/test');
const { STATIC_ROUTES } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de marketing static routes en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar que rutas estáticas de marketing/contenido estén saludables:
 * - responden sin 5xx
 * - no muestran pantallas hard-error (404/502)
 * - renderizan shell visible (h1/main)
 *
 * Esto ayuda a detectar regresiones de routing/render que no siempre
 * se cubren con flujos de compra.
 */
const MARKETING_STATIC_ROUTES = [
  {
    path: STATIC_ROUTES.cobertura,
    label: 'Cobertura',
    headingHint: /cobertura|ciudades|entrega/i,
  },
  {
    path: STATIC_ROUTES.serviciosYEventos,
    label: 'Servicios y eventos',
    headingHint: /servicios|eventos|corporativos/i,
  },
  {
    path: STATIC_ROUTES.faqIndex,
    label: 'FAQ index',
    headingHint: /help center|ayuda|faq/i,
  },
];

async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

test.describe('Marketing static routes smoke', () => {
  for (const routeConfig of MARKETING_STATIC_ROUTES) {
    test(`@smoke @site static route "${routeConfig.label}" should render healthy content`, async ({ page }) => {
      test.setTimeout(45000);

      const response = await page.goto(routeConfig.path, { waitUntil: 'domcontentloaded' });
      expect(
        response?.status(),
        `Route ${routeConfig.path} should not return server-side 5xx`
      ).toBeLessThan(500);

      await page.waitForLoadState('networkidle').catch(() => {});

      const hardError = await hasHardError(page);
      expect(
        hardError,
        `Route ${routeConfig.path} should not render a hard 404/502 page`
      ).toBe(false);

      const hasReadableBody = await page
        .evaluate(() => (document.body?.innerText || '').trim().length > 40)
        .catch(() => false);
      expect(
        hasReadableBody,
        `Route ${routeConfig.path} should render readable page content`
      ).toBe(true);

      // Señal suave de contenido: al menos un h1 o heading relevante por ruta.
      const headingVisible = await page
        .locator('h1, h2')
        .filter({ hasText: routeConfig.headingHint })
        .first()
        .isVisible()
        .catch(() => false);

      if (!headingVisible) {
        // Fallback: que exista cualquier h1/h2 visible para evitar falso rojo por copy dinámico.
        const anyHeadingVisible = await page.locator('h1, h2').first().isVisible().catch(() => false);
        expect(
          anyHeadingVisible,
          `Route ${routeConfig.path} should expose visible heading content`
        ).toBe(true);
      }
    });
  }
});
