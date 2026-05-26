const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar la respuesta del login cuando la contrasena es incorrecta.
// Validaciones clave:
// 1) Codigo de estado esperado para credencial invalida.
// 2) Mensaje/estructura de error alineada al contrato de auth.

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

test.describe('Login API - Contraseña Incorrecta', () => {
  test('@api @auth @login @password L02 - Intento de login con contraseña incorrecta', async ({ request, page }) => {
    const loginEmail = process.env.API_LOGIN_EMAIL || process.env.EF_USER;
    const wrongPassword = process.env.API_LOGIN_WRONG_PASSWORD || 'ContrasenaIncorrecta123';
    const legacyLoginUrl = resolveApiUrl('/v1/core/client/login', process.env.API_LOGIN_URL);

    // Modo 1: endpoint legacy (/v1/core/client/login) cuando está configurado.
    if (legacyLoginUrl) {
      test.skip(
        !loginEmail,
        'Set API_LOGIN_EMAIL (or EF_USER) to run legacy API wrong-password login.'
      );

      const response = await request.post(legacyLoginUrl, {
        data: {
          login_method: 'email',
          email: loginEmail,
          password: wrongPassword,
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
      expect(body.error.message).toBe('login_alert_wrongpsswd_title');
      expect(body.error.errors).toHaveLength(1);
      expect(body.error.errors[0]).toMatchObject({
        key: 'login_alert_wrongpsswd_title',
      });
      return;
    }

    // Modo 2: auth del storefront (Auth.js) cuando no hay API legacy configurada.
    const storefrontBaseUrl = normalizeStorefrontBaseUrl(process.env.BASE_URL);
    test.skip(
      !storefrontBaseUrl || !loginEmail,
      'Set BASE_URL and API_LOGIN_EMAIL (or EF_USER) to run storefront wrong-password login.'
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
        email: loginEmail,
        password: wrongPassword,
        method: 'email',
        redirect: 'false',
        csrfToken: csrfBody.csrfToken,
        callbackUrl: `${storefrontBaseUrl}/`,
        json: 'true',
      },
    });

    expect(loginResponse.status()).toBe(401);
    const loginJson = await loginResponse.json();
    expect(loginJson.url, `Storefront wrong-password response should include auth error: ${JSON.stringify(loginJson)}`).toContain('/api/auth/error');

    const authError = parseAuthErrorFromCallbackUrl(loginJson.url);
    if (authError?.data?.error?.errors?.length) {
      expect(authError.data.error.errors[0]).toMatchObject({
        key: 'login_alert_wrongpsswd_title',
      });
    } else {
      expect(
        loginJson.url,
        'Wrong-password response should contain the expected backend error key.'
      ).toContain('login_alert_wrongpsswd_title');
    }

    const sessionResponse = await page.request.get('/api/auth/session');
    expect(sessionResponse.status()).toBe(200);
    const sessionJson = await sessionResponse.json();
    expect(
      sessionJson?.user,
      `Session should remain unauthenticated for wrong password. Received: ${JSON.stringify(sessionJson)}`
    ).toBeFalsy();
  });
});
