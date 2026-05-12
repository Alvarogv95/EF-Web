const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de reset password token form validation en regression para el modulo de auth.
// Validaciones clave:
// 1) Un token invalido se maneja de forma controlada sin hard failures.

/**
 * Objetivo:
 * Profundizar cobertura funcional de /clients/reset-password/:token sin mutar cuentas:
 * - token invalido => manejo controlado (sin 5xx/502)
 * - token invalido => sin crash y con UI controlada
 */
async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

test.describe('Reset password token form validation regression', () => {
  test('@regression invalid reset token should render controlled expired flow', async ({ page }) => {
    test.setTimeout(60000);
    const invalidToken = `invalid-token-${Date.now()}`;

    const response = await page.goto(`/clients/reset-password/${invalidToken}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status(), 'Invalid reset token route should not return server-side 5xx').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'Invalid reset token route should not end in hard 404/502 page').toBe(false);

    const expiredUiVisible = await page
      .locator('text=/expirad|venci|inv[aá]lid|token|int[eé]ntalo de nuevo|solicita/i')
      .first()
      .isVisible()
      .catch(() => false);
    const hasPasswordInput = await page.locator('input[type="password"]').first().isVisible().catch(() => false);

    expect(
      expiredUiVisible || !hasPasswordInput,
      'Invalid token should show controlled expired/invalid flow instead of active reset form'
    ).toBe(true);
  });

});
