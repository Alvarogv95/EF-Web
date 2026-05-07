const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de tokenized routes happy path en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Cubrir happy path de rutas tokenizadas con datos reales/vigentes.
 *
 * Variables requeridas (token/code/id reales):
 * - EF_RESET_PASSWORD_TOKEN
 * - EF_REMOTE_TRANSACTION_CODE
 * - EF_CLRT_CODE (opcional, usa EF_REMOTE_TRANSACTION_CODE como fallback)
 * - EF_ENCUESTA_SERVICIO_ID
 */

async function has502(page) {
  return page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
}

async function hasAppNotFound(page) {
  return page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
}

async function hasReadableBody(page, minChars = 60) {
  return page
    .evaluate(
      threshold => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().length > threshold,
      minChars
    )
    .catch(() => false);
}

async function validateHealthyNavigation(page, targetPath) {
  const response = await page.goto(targetPath, { waitUntil: 'domcontentloaded' });
  expect(
    response?.status(),
    `Route ${targetPath} should not return server-side 5xx`
  ).toBeLessThan(500);

  await page.waitForLoadState('networkidle').catch(() => {});

  const hard502 = await has502(page);
  expect(hard502, `Route ${targetPath} should not end in 502`).toBe(false);

  const appNotFound = await hasAppNotFound(page);
  expect(appNotFound, `Route ${targetPath} should not render app not-found`).toBe(false);
}

test.describe('Tokenized routes happy path smoke', () => {
  test('@smoke valid reset-password token should render reset flow UI', async ({ page }) => {
    test.setTimeout(60000);
    const token = (process.env.EF_RESET_PASSWORD_TOKEN || '').trim();
    test.skip(!token, 'Set EF_RESET_PASSWORD_TOKEN with a valid reset token.');

    const targetPath = `/clients/reset-password/${encodeURIComponent(token)}`;
    await validateHealthyNavigation(page, targetPath);

    const hasPasswordInput = await page.locator('input[type="password"]').first().isVisible().catch(() => false);
    const hasResetAction = await page
      .getByRole('button', { name: /restablecer|cambiar|continuar|guardar|reset/i })
      .first()
      .isVisible()
      .catch(() => false);
    const readableBody = await hasReadableBody(page, 80);

    expect(
      hasPasswordInput || hasResetAction || readableBody,
      'Reset password route should expose reset-password UI with a valid token'
    ).toBe(true);
  });

  test('@smoke valid remote-transaction code should render transaction flow UI', async ({ page }) => {
    test.setTimeout(60000);
    const code = (process.env.EF_REMOTE_TRANSACTION_CODE || '').trim();
    test.skip(!code, 'Set EF_REMOTE_TRANSACTION_CODE with a valid remote transaction code.');

    const targetPath = `/clients/remote-transaction/${encodeURIComponent(code)}`;
    await validateHealthyNavigation(page, targetPath);

    const routeIsPreserved = /\/clients\/remote-transaction\//i.test(page.url());
    const hasTransactionSignals = await page
      .getByText(/transacci[oó]n|pago|pedido|orden|confirmaci[oó]n/i)
      .first()
      .isVisible()
      .catch(() => false);
    const readableBody = await hasReadableBody(page, 100);

    expect(
      routeIsPreserved && (hasTransactionSignals || readableBody),
      'Remote transaction route should render transaction context with a valid code'
    ).toBe(true);
  });

  test('@smoke valid clrt code should redirect to long route and render content', async ({ page }) => {
    test.setTimeout(60000);
    const code = (process.env.EF_CLRT_CODE || process.env.EF_REMOTE_TRANSACTION_CODE || '').trim();
    test.skip(!code, 'Set EF_CLRT_CODE (or EF_REMOTE_TRANSACTION_CODE) with a valid short-link code.');

    const targetPath = `/clrt/${encodeURIComponent(code)}`;
    await validateHealthyNavigation(page, targetPath);

    const currentUrl = page.url();
    const redirectedToLongRoute = /\/clients\/remote-transaction\//i.test(currentUrl);
    const stayedInShortRoute = /\/clrt\//i.test(currentUrl);
    const readableBody = await hasReadableBody(page, 100);

    expect(
      redirectedToLongRoute && !stayedInShortRoute && readableBody,
      `CLRT route should redirect to long route and render content. Final URL: ${currentUrl}`
    ).toBe(true);
  });

  test('@smoke valid encuestaservicio id should render survey UI', async ({ page }) => {
    test.setTimeout(60000);
    const surveyId = (process.env.EF_ENCUESTA_SERVICIO_ID || '').trim();
    test.skip(!surveyId, 'Set EF_ENCUESTA_SERVICIO_ID with a valid survey id.');

    const targetPath = `/encuestaservicio/${encodeURIComponent(surveyId)}`;
    await validateHealthyNavigation(page, targetPath);

    const hasSurveySignals = await page
      .getByText(/encuesta|servicio|califica|opini[oó]n|satisfacci[oó]n/i)
      .first()
      .isVisible()
      .catch(() => false);
    const hasIframe = await page.locator('iframe').first().isVisible().catch(() => false);
    const readableBody = await hasReadableBody(page, 80);

    expect(
      hasSurveySignals || hasIframe || readableBody,
      'Survey route should render survey-related UI with a valid id'
    ).toBe(true);
  });
});
