const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de legal information pages en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Rutas internas del storefront QA/prod donde vive contenido legal / FAQ.
 * Evitamos rutas que en QA respondan sin contenido útil (p. ej. políticas con 422 en document).
 */
const LEGAL_HUB_PATHS = [
    { path: '/faq/18', note: 'Hub FAQ (términos, políticas, anclas)' },
    { path: '/faq/16', note: 'FAQ cómo comprar' },
];

test.describe('Legal / marketing — páginas internas', () => {

    for (const { path, note } of LEGAL_HUB_PATHS) {
        test(`@smoke @site ML-UI-01 FAQ page renders (${path}) — ${note}`, async ({ page }) => {
            test.setTimeout(60000);

            const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
            expect(
                response?.status(),
                `La navegación a ${path} no debería ser error de servidor`
            ).toBeLessThan(500);

            await expect(
                page.locator('h1').first(),
                `Debe existir un título principal en ${path}`
            ).toBeVisible({ timeout: 45000 });
        });
    }
});
