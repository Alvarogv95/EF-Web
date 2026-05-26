const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de cx operator token auth en regression para el modulo de auth.
// Validaciones clave:
// 1) Un token invalido no debe provocar fallas hard (404/502/5xx).

/**
 * Objetivo:
 * Cubrir comportamiento de la ruta /cx/:operatorId/:token usada por operadores:
 * - ruta invalida manejada de forma controlada
 * - ruta invalida sin hard crashes ni bloqueos del app shell
 */
async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

test.describe('CX operator token auth regression', () => {
  test('@regression invalid cx token should remain controlled without hard failure', async ({ page }) => {
    test.setTimeout(60000);
    const invalidPath = `/cx/${Date.now()}/invalid-token-${Date.now()}`;

    const response = await page.goto(invalidPath, { waitUntil: 'domcontentloaded' });
    expect(response?.status(), 'Invalid cx route should not return server-side 5xx').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'Invalid cx route should not render hard 404/502 page').toBe(false);

    const stillOnCx = /\/cx\//i.test(page.url());
    const hasControlledSignals = await page
      .getByText(/autenticando|redirigiendo|error|inv[aá]lid|token/i)
      .first()
      .isVisible()
      .catch(() => false);
    const readableBody = await page
      .evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().length > 30)
      .catch(() => false);

    expect(
      stillOnCx || hasControlledSignals || readableBody,
      'Invalid cx token should keep controlled UI state without app crash'
    ).toBe(true);
  });

});
