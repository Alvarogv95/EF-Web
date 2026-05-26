const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de tokenized routes guest en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar que rutas tokenizadas/código (compartidas por correo/links externos)
 * se manejen de forma robusta en modo guest, incluso con valores inválidos.
 *
 * Cobertura:
 * - /clients/reset-password/:token
 * - /clients/remote-transaction/:code
 * - /clrt/:code (short redirect)
 * - /encuestaservicio/:id
 * - /cx/:operatorId/:token
 *
 * Criterio:
 * - nunca 5xx/502 hard failure
 * - comportamiento controlado (render o 404 manejado por app)
 */
const TOKENIZED_ROUTES = [
  {
    label: 'reset-password invalid token',
    pathBuilder: () => `/clients/reset-password/invalid-token-${Date.now()}`,
  },
  {
    label: 'remote-transaction invalid code',
    pathBuilder: () => `/clients/remote-transaction/invalid-code-${Date.now()}`,
  },
  {
    label: 'clrt short invalid code',
    pathBuilder: () => `/clrt/invalid-code-${Date.now()}`,
  },
  {
    label: 'encuestaservicio synthetic id',
    pathBuilder: () => `/encuestaservicio/${Date.now()}`,
  },
  {
    label: 'cx operator synthetic token',
    pathBuilder: () => `/cx/${Date.now()}/invalid-token-${Date.now()}`,
  },
];

async function has502(page) {
  return page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
}

test.describe('Tokenized routes guest smoke', () => {
  for (const routeConfig of TOKENIZED_ROUTES) {
    test(`@smoke @site ${routeConfig.label} should be handled without server crash`, async ({ page }) => {
      test.setTimeout(45000);

      const targetPath = routeConfig.pathBuilder();
      const response = await page.goto(targetPath, { waitUntil: 'domcontentloaded' });
      expect(
        response?.status(),
        `Route ${targetPath} should not return server-side 5xx`
      ).toBeLessThan(500);

      await page.waitForLoadState('networkidle').catch(() => {});

      const hard502 = await has502(page);
      expect(hard502, `Route ${targetPath} should not end in 502`).toBe(false);

      // Señales de manejo controlado:
      // - render de contenido legible, o
      // - not-found app page manejada.
      const readableBody = await page
        .evaluate(() => (document.body?.innerText || '').trim().length > 30)
        .catch(() => false);
      const appNotFound = await page
        .getByText(/Esta p[aá]gina no existe/i)
        .first()
        .isVisible()
        .catch(() => false);

      expect(
        readableBody || appNotFound,
        `Route ${targetPath} should render controlled UI or app-level not-found`
      ).toBe(true);
    });
  }
});
