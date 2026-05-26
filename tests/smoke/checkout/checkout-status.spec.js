const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de checkout status en smoke para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar que la pantalla de estatus de pedido siga renderizando correctamente.
 *
 * Requisito de datos:
 * - Define CHECKOUT_STATUS_ORDER_ID con un orderId válido de QA.
 *
 * ¿Por qué smoke y no regression?
 * - Esta suite busca detectar rápido regresiones en ruta/render.
 * - No intenta validar todas las variantes de estado del pedido.
 */
test.describe('Checkout status smoke', () => {
  test('@smoke @checkout checkout status page renders with valid order id', async ({ page }) => {
    test.setTimeout(60000);

    const orderId = process.env.CHECKOUT_STATUS_ORDER_ID;
    test.skip(
      !orderId,
      'Set CHECKOUT_STATUS_ORDER_ID (valid QA order id) to run checkout status smoke.'
    );

    await test.step('open status route and verify backend response is not server error', async () => {
      const response = await page.goto(`/checkout/status/${orderId}`, {
        waitUntil: 'domcontentloaded',
      });
      expect(
        response?.status(),
        'The checkout status route should not return server errors for a valid order id'
      ).toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});
    });

    await test.step('validate status page shell and key sections', async () => {
      // Validamos señales de página de estatus sin acoplar el test a un copy exacto.
      const pageLooksValid = await expect
        .poll(async () => {
          const onStatusPath = /\/checkout\/status\/[^/?#]+/i.test(page.url());
          const mainVisible = await page.locator('main').first().isVisible().catch(() => false);
          const has404 = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
          const has502 = await page.getByRole('heading', { name: /502 Bad Gateway/i }).isVisible().catch(() => false);
          const hasStatusSignals = await page
            .getByText(/pedido|orden|estatus|status|n[uú]mero de referencia|oxxo|pago/i)
            .first()
            .isVisible()
            .catch(() => false);
          return onStatusPath && mainVisible && hasStatusSignals && !has404 && !has502;
        }, { timeout: 20000 })
        .toBe(true)
        .then(() => true)
        .catch(() => false);

      expect(pageLooksValid, 'Checkout status page should render status/order signals').toBe(true);
    });
  });

  test('@smoke @checkout checkout status handles invalid order id gracefully', async ({ page }) => {
    test.setTimeout(45000);

    // Caso negativo controlado: route con id inexistente.
    const invalidOrderId = `invalid-${Date.now()}`;
    const response = await page.goto(`/checkout/status/${invalidOrderId}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(
      response?.status(),
      'Invalid order id should be handled without server-side 5xx'
    ).toBeLessThan(500);

    await page.waitForLoadState('networkidle').catch(() => {});

    const hasHardFailure = await page
      .getByRole('heading', { name: /502 Bad Gateway/i })
      .isVisible()
      .catch(() => false);
    expect(hasHardFailure, 'Invalid order route should not crash with 502').toBe(false);
  });
});
