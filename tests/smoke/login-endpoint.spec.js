import { test, expect } from '@playwright/test';

test.describe('Login API', () => {

  test('L01 - Login exitoso', async ({ request }) => {

    const response = await request.post(
      'https://ef-storefront-backend-dev.enviaflores.com/v1/core/client/login',
      {
        data: {
          login_method: 'email',
          email: 'angelzacarias010@gmail.com',
          password: 'Angel28',
          operator_id: 1,
          sync: true
        },
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );
    console.log('STATUS:', response.status());
    console.log('BODY:', await response.text());

    // Status
    expect(response.status()).toBe(200);

    const body = await response.json();

    console.log(body);

    // Validaciones
    expect(body.ok).toBe(true);
    expect(body.uuid).toBeTruthy();

    expect(body.data).toBeTruthy();
    expect(body.data.token).toBeTruthy();
    expect(body.data.refresh_token).toBeTruthy();

    expect(body.data.client.email)
      .toBe('angelzacarias010@gmail.com');

  });

});

