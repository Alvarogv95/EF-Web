import { test, expect } from '@playwright/test';

test.describe('Login API', () => {

  test('usuario inexistente', async ({ request }) => {

    const response = await request.post('/v1/core/client/login', 
      {
        data: {
          login_method: 'email',
          email: 'usuario.inexistente@enviaflores.com',
          password: 'Incorrecto28',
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
    expect(response.status()).toBe(422);

    const body = await response.json();

    console.log(body);

    // Validaciones
    expect(body.ok).toBe(false);
    expect(body.uuid).toBeTruthy();

    expect(body.error.message).toBe('client_not_found');
    expect(body.error.errors).toHaveLength(1);

    expect(body.error.errors[0]).toMatchObject({
      key: 'client_not_found',
    });

  });

});
