const { test, expect } = require('@playwright/test');

test.describe('Login API', () => {

  test('L01 - Login exitoso', async ({ request }) => {
    test.skip(
      !process.env.API_LOGIN_URL ||
        !process.env.API_LOGIN_EMAIL ||
        !process.env.API_LOGIN_PASSWORD,
      'Set API_LOGIN_URL, API_LOGIN_EMAIL and API_LOGIN_PASSWORD to enable the API login smoke.'
    );

    const response = await request.post(process.env.API_LOGIN_URL, {
      data: {
        login_method: 'email',
        email: process.env.API_LOGIN_EMAIL,
        password: process.env.API_LOGIN_PASSWORD,
        operator_id: Number(process.env.API_LOGIN_OPERATOR_ID ?? 1),
        sync: true
      },
      headers: {
        'Content-Type': 'application/json'
      }
    });

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.ok).toBe(true);
    expect(body.data.token).toBeTruthy();
    expect(body.data.refresh_token).toBeTruthy();
    expect(body.data.client.email).toBe(process.env.API_LOGIN_EMAIL);

  });

});
