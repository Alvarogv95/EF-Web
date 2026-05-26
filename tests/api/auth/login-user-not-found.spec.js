const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar la respuesta del login cuando el usuario no existe.
// Validaciones clave:
// 1) Codigo de estado esperado para "usuario no encontrado".
// 2) Mensaje/estructura de error consistente con el contrato.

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

function parseAuthErrorFromCallbackUrl(callbackUrl) {
  try {
    const parsedUrl = new URL(callbackUrl);
    const errorParam = parsedUrl.searchParams.get('error');
    if (!errorParam) {
      return null;
    }

    if (errorParam.startsWith('{')) {
      return JSON.parse(errorParam);
    }

    return { raw: errorParam };
  } catch {
    return null;
  }
}

test.describe('Login API', () => {
  test('@api @auth @login usuario inexistente', async ({ request, page }) => {
    const nonExistentEmail = process.env.API_LOGIN_NON_EXISTENT_EMAIL || 'usuario.inexistente@enviaflores.com';
    const passwordForValidation = process.env.API_LOGIN_NON_EXISTENT_PASSWORD || 'Incorrecto28';
    const legacyLoginUrl = resolveApiUrl('/v1/core/client/login', process.env.API_LOGIN_URL);

    // Modo 1: endpoint legacy (/v1/core/client/login) cuando está configurado.
    if (legacyLoginUrl) {
      const response = await request.post(legacyLoginUrl, {
        data: {
          login_method: 'email',
          email: nonExistentEmail,
          password: passwordForValidation,
          operator_id: Number(process.env.API_LOGIN_OPERATOR_ID ?? 1),
          sync: true,
        },
        headers: {
          'Content-Type': 'application/json',
        },
      });

      expect(response.status()).toBe(422);

      const rawBody = await response.text();
      expect(
        rawBody,
        'Legacy login endpoint returned HTML instead of JSON. Verify API_LOGIN_URL/API_BASE_URL.'
      ).not.toMatch(/^<!doctype/i);
      const body = JSON.parse(rawBody);

      expect(body.ok).toBe(false);
      expect(body.uuid).toBeTruthy();
      expect(body.error.message).toBe('client_not_found');
      expect(body.error.errors).toHaveLength(1);
      expect(body.error.errors[0]).toMatchObject({
        key: 'client_not_found',
      });
      return;
    }

    // Modo 2: auth del storefront (Auth.js) cuando no hay API legacy configurada.
    const storefrontBaseUrl = normalizeStorefrontBaseUrl(process.env.BASE_URL);
    test.skip(
      !storefrontBaseUrl,
      'Set BASE_URL to run storefront non-existent-user login validation.'
    );

    await page.context().clearCookies();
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
        email: nonExistentEmail,
        password: passwordForValidation,
        method: 'email',
        redirect: 'false',
        csrfToken: csrfBody.csrfToken,
        callbackUrl: `${storefrontBaseUrl}/`,
        json: 'true',
      },
    });

    expect(loginResponse.status()).toBe(401);
    const loginJson = await loginResponse.json();
    expect(
      loginJson.url,
      `Storefront non-existent-user response should include auth error: ${JSON.stringify(loginJson)}`
    ).toContain('/api/auth/error');

    const authError = parseAuthErrorFromCallbackUrl(loginJson.url);
    if (authError?.data?.error?.errors?.length) {
      expect(authError.data.error.errors[0]).toMatchObject({
        key: 'client_not_found',
      });
    } else {
      expect(
        loginJson.url,
        'Non-existent-user response should contain the expected backend error key.'
      ).toContain('client_not_found');
    }

    const sessionResponse = await page.request.get('/api/auth/session');
    expect(sessionResponse.status()).toBe(200);
    const sessionJson = await sessionResponse.json();
    expect(
      sessionJson?.user,
      `Session should remain unauthenticated for non-existent user. Received: ${JSON.stringify(sessionJson)}`
    ).toBeFalsy();
  });
});
