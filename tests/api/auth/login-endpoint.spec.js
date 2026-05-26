const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el comportamiento funcional del endpoint de login.
// Validaciones clave:
// 1) Respuesta esperada con credenciales validas.
// 2) Manejo correcto de errores con credenciales invalidas o incompletas.

function resolveApiUrl(path, explicitUrl) {
  if (explicitUrl) {
    return explicitUrl;
  }

  if (!process.env.API_BASE_URL) {
    return null;
  }

  return new URL(path, process.env.API_BASE_URL).toString();
}

function normalizeStorefrontBaseUrl(rawUrl) {
  if (!rawUrl) {
    return null;
  }

  return rawUrl
    .trim()
    .replace(/[\r\n\t]/g, '')
    .replace(/\/+$/, '');
}

test.describe('Login API', () => {
  test('@api @auth @login L01 - Login exitoso', async ({ request, page }) => {
    const loginEmail = process.env.API_LOGIN_EMAIL || process.env.EF_USER;
    const loginPassword = process.env.API_LOGIN_PASSWORD || process.env.EF_PASS;
    const legacyLoginUrl = resolveApiUrl('/v1/core/client/login', process.env.API_LOGIN_URL);

    // Modo 1: endpoint legacy (/v1/core/client/login) cuando está configurado.
    if (legacyLoginUrl) {
      test.skip(
        !loginEmail || !loginPassword,
        'Set API_LOGIN_EMAIL/API_LOGIN_PASSWORD (or EF_USER/EF_PASS) to run legacy API login.'
      );

      const response = await request.post(legacyLoginUrl, {
        data: {
          login_method: 'email',
          email: loginEmail,
          password: loginPassword,
          operator_id: Number(process.env.API_LOGIN_OPERATOR_ID ?? 1),
          sync: true,
        },
        headers: {
          'Content-Type': 'application/json',
        },
      });

      expect(response.status()).toBe(200);
      const rawBody = await response.text();
      expect(
        rawBody,
        'Legacy login endpoint returned HTML instead of JSON. Verify API_LOGIN_URL/API_BASE_URL.'
      ).not.toMatch(/^<!doctype/i);

      const body = JSON.parse(rawBody);
      expect(body.ok).toBe(true);
      expect(body.data.token).toBeTruthy();
      expect(body.data.refresh_token).toBeTruthy();
      expect(body.data.client.email).toBe(loginEmail);
      return;
    }

    // Modo 2: auth del storefront (Auth.js) usando el contexto del browser.
    const storefrontBaseUrl = normalizeStorefrontBaseUrl(process.env.BASE_URL);
    test.skip(
      !storefrontBaseUrl || !loginEmail || !loginPassword,
      'Set BASE_URL and API_LOGIN_EMAIL/API_LOGIN_PASSWORD (or EF_USER/EF_PASS) to run storefront auth login.'
    );

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    const csrfResponse = await page.request.get('/api/auth/csrf');
    expect(csrfResponse.status()).toBe(200);
    const csrfBody = await csrfResponse.json();
    expect(csrfBody.csrfToken, 'CSRF token should be present for Auth.js login').toBeTruthy();

    const loginResponse = await page.request.post('/api/auth/callback/credentials', {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `${storefrontBaseUrl}/`,
      },
      form: {
        email: loginEmail,
        password: loginPassword,
        method: 'email',
        redirect: 'false',
        csrfToken: csrfBody.csrfToken,
        callbackUrl: `${storefrontBaseUrl}/`,
        json: 'true',
      },
    });

    expect(loginResponse.status()).toBe(200);
    const loginJson = await loginResponse.json();
    expect(
      loginJson.url,
      `Storefront auth callback returned error redirect: ${JSON.stringify(loginJson)}`
    ).not.toContain('/api/auth/error');

    const sessionResponse = await page.request.get('/api/auth/session');
    expect(sessionResponse.status()).toBe(200);
    const sessionJson = await sessionResponse.json();
    expect(sessionJson.user?.email, 'Authenticated session should expose the logged-in email').toBeTruthy();
  });
});
