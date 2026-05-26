const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de home banner differentiators en smoke para el modulo de home.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Cubrir bloques de marketing críticos del home:
 * - Banner/hero inicial
 * - Sección de compromisos/diferenciadores
 *
 * Este smoke no valida diseño pixel-perfect; valida que los módulos
 * existan, tengan contenido visible y no queden en estado roto.
 */
test.describe('Home marketing blocks smoke', () => {
  test('@smoke @home home should render hero and differentiators blocks', async ({ page }) => {
    test.setTimeout(60000);

    await test.step('open home and verify route health', async () => {
      const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'Home should not return server error').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});
    });

    await test.step('validate hero/delivery area is visible', async () => {
      const heroLooksValid = await expect
        .poll(async () => {
          const hasDeliveryQuestion = await page
            .getByText(/¿A d[oó]nde quieres enviar\?/i)
            .first()
            .isVisible()
            .catch(() => false);
          const hasViewGifts = await page
            .getByRole('button', { name: /ver regalos/i })
            .first()
            .isVisible()
            .catch(() => false);
          return hasDeliveryQuestion || hasViewGifts;
        }, { timeout: 20000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(heroLooksValid, 'Home should expose delivery/hero interaction area').toBe(true);
    });

    await test.step('validate differentiators section has visible content cards', async () => {
      // La sección suele incluir copy como "Compromisos" o claims de servicio.
      const differentiatorsSection = page
        .locator('section, div')
        .filter({
          has: page.getByText(/Compromisos|Entrega garantizada|Flores calidad exportaci[oó]n/i).first(),
        })
        .first();

      await expect(
        differentiatorsSection,
        'Differentiators section should be visible on home'
      ).toBeVisible({ timeout: 20000 });

      // Verificamos presencia mínima de contenido crítico de valor.
      const visibleClaims = await page
        .getByText(/Entrega garantizada|Flores calidad exportaci[oó]n|Regalos personalizados/i)
        .evaluateAll((nodes) => {
          return nodes.filter((node) => {
            const style = window.getComputedStyle(node);
            const rect = node.getBoundingClientRect();
            return style.display !== 'none' && style.visibility !== 'hidden' && rect.height > 0;
          }).length;
        })
        .catch(() => 0);

      expect(
        visibleClaims,
        'Differentiators section should display at least one visible commitment claim'
      ).toBeGreaterThan(0);
    });
  });
});
