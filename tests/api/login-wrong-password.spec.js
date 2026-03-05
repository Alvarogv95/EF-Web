import {test, expect} from '@playwright/test';

test.describe('Login API - Contraseña Incorrecta', () => { 
    test('L02 - Intento de login con contraseña incorrecta', async ({request}) => { 
        const response = await request.post('/v1/core/client/login', {
            data: {
                login_method: 'email',
                email: 'angelzacarias010@gmail.com',
                password: 'ContraseñaIncorrecta',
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

        expect(response.status()).toBe(422);
        const body = await response.json();
        expect(body.ok).toBe(false);
        expect(body.uuid).toBeTruthy();
        expect(body.error.message).toBe('login_alert_wrongpsswd_title');
        expect(body.error.errors).toHaveLength(1);
        expect(body.error.errors[0]).toMatchObject({
            Key: 'login_alert_wrongpsswd_title',
     });

});

});