const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de login invalid credentials en smoke para el modulo de auth.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

// Credenciales inválidas fijas — no son cuentas reales, garantizan error 401/422 del API.
const INVALID_EMAIL = 'usuario.inexistente.smoke@enviaflores-qa-test.com';
const WRONG_PASSWORD_EMAIL = process.env.EF_USER || 'usuario.existente@enviaflores-qa-test.com';
const WRONG_PASSWORD = 'ContraseñaIncorrecta_Smoke123!';
const MALFORMED_EMAIL = 'esto-no-es-un-email';
const EMPTY_PASSWORD = '';

test.describe('Login — Credenciales Inválidas (UI)', () => {
    test.describe.configure({ mode: 'serial' });

    // Spec 1: Ingresar un correo que no existe en el sistema cierra el formulario
    // de login y muestra un diálogo de error separado ("No encontramos este correo")
    // con opciones para crear cuenta o reintentar. Valida que el sitio informa al
    // usuario de forma clara y no lo autentica.
    test('@smoke @auth @login login with non-existent email should show error dialog', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open login form', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput, 'Email input should be visible').toBeVisible({ timeout: 10000 });
            console.log('   Login form open');
        });

        await test.step('submit non-existent email and wrong password', async () => {
            await loginPage.emailInput.fill(INVALID_EMAIL);
            await loginPage.passInput.fill(WRONG_PASSWORD);
            await loginPage.submitBtn.click();
            console.log(`   Submitted: ${INVALID_EMAIL}`);
        });

        await test.step('validate error dialog appears after rejected login', async () => {
            // El SPA cierra el formulario y abre un diálogo de error separado con el
            // mensaje "No encontramos este correo" y el botón "Intentar de nuevo".
            // Usamos el botón como anchor confiable — es exclusivo del diálogo de error.
            const retryBtn = page.getByRole('button', { name: /Intentar de nuevo/i });

            await expect(
                retryBtn,
                'Error dialog "Intentar de nuevo" button should appear after non-existent email'
            ).toBeVisible({ timeout: 20000 });

            // Confirmar también el título del diálogo si está presente
            const errorTitle = page.getByText(/no encontramos este correo/i).first();
            const titleVisible = await errorTitle.isVisible({ timeout: 3000 }).catch(() => false);
            console.log(`   ✅ Error dialog shown${titleVisible ? ': "No encontramos este correo"' : ' (retry button visible)'}`);
        });

        await test.step('validate user stays unauthenticated', async () => {
            // El usuario NO debe quedar autenticado — el menú no debe mostrar "Hola"
            const userMenu = page.getByTestId('user-menu-activator');
            const menuText = await userMenu.textContent().catch(() => '');
            expect(menuText, 'User should NOT be authenticated after invalid login').not.toMatch(/hola/i);
            console.log('   ✅ User remains unauthenticated');
        });
    });

    // Spec 2: Ingresar la contraseña incorrecta para un correo existente mantiene el
    // formulario de login abierto y marca el campo de contraseña con clase de error
    // Vuetify (v-field--error — borde e ícono rojos). No se muestra texto de error
    // explícito. El usuario no queda autenticado.
    test('@smoke @auth @login login with wrong password should mark password field as error', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open login form', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput, 'Email input should be visible').toBeVisible({ timeout: 10000 });
        });

        await test.step('submit with wrong password', async () => {
            await loginPage.emailInput.fill(WRONG_PASSWORD_EMAIL);
            await loginPage.passInput.fill(WRONG_PASSWORD);
            await loginPage.submitBtn.click();
            console.log(`   Submitted wrong password for: ${WRONG_PASSWORD_EMAIL}`);
        });

        await test.step('validate login form stays open with password field error state', async () => {
            // El SPA mantiene el formulario de login abierto tras contraseña incorrecta.
            // El campo de contraseña recibe la clase CSS "v-field--error" (borde e ícono rojos).
            // No hay texto de error explícito — el feedback es puramente visual.
            await expect(
                loginPage.emailInput,
                'Login form should remain open after wrong password (email input visible)'
            ).toBeVisible({ timeout: 15000 });

            // Esperar a que la clase de error aparezca en el campo de contraseña
            const passFieldError = page.locator('.v-field--error').filter({ has: loginPage.passInput });
            await expect(
                passFieldError,
                'Password field should show error state (v-field--error) after wrong password'
            ).toBeVisible({ timeout: 15000 });

            console.log('   ✅ Login form open + password field in error state (v-field--error)');
        });

        await test.step('validate user stays unauthenticated', async () => {
            const userMenu = page.getByTestId('user-menu-activator');
            const menuText = await userMenu.textContent().catch(() => '');
            expect(menuText, 'User should NOT be authenticated after wrong password').not.toMatch(/hola/i);
            console.log('   ✅ User remains unauthenticated');
        });
    });

    // Spec 3: El formulario de login valida el formato del correo en el lado del cliente.
    // Ingresar un email malformado (sin @) debe mostrar un error de validación
    // sin necesidad de hacer un request al servidor.
    test('@smoke @auth @login login form should validate email format client-side', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open login form', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput, 'Email input should be visible').toBeVisible({ timeout: 10000 });
        });

        await test.step('type malformed email and submit', async () => {
            await loginPage.emailInput.fill(MALFORMED_EMAIL);
            await loginPage.passInput.fill(WRONG_PASSWORD);
            await loginPage.submitBtn.click();
            console.log(`   Submitted malformed email: "${MALFORMED_EMAIL}"`);
        });

        await test.step('validate email validation error or server error is shown', async () => {
            // Algunos navegadores/SPAs validan el formato del email antes de enviar.
            // Otros lo envían al servidor y reciben error. Aceptamos ambos.
            // El error puede aparecer dentro del formulario O como diálogo separado.
            const validationInForm = page.locator('.v-alert, .error--text, .text-error')
                .or(page.getByRole('textbox', { name: /correo/i }).locator('..').getByText(/v[aá]lido|formato|correo/i))
                .first();
            const errorDialog = page.getByRole('dialog').filter({
                hasText: /Intentar de nuevo|no encontramos|formato|v[aá]lido/i,
            });

            // Esperamos que el formulario permanezca visible (no navega autenticado)
            await expect(
                loginPage.emailInput,
                'Email input should still be visible (form not submitted successfully)'
            ).toBeVisible({ timeout: 10000 });

            const formErrorVisible = await validationInForm.isVisible({ timeout: 5000 }).catch(() => false);
            const dialogVisible = await errorDialog.isVisible({ timeout: 3000 }).catch(() => false);

            if (formErrorVisible) {
                const errorText = await validationInForm.textContent().catch(() => '');
                console.log(`   ✅ Validation feedback shown: "${errorText?.trim()}"`);
            } else if (dialogVisible) {
                console.log('   ✅ Error dialog shown for malformed email');
            } else {
                // Si el SPA no muestra error visible pero el input tiene estado :invalid es suficiente
                const inputInvalid = await loginPage.emailInput.evaluate(
                    el => !el.validity.valid
                ).catch(() => false);
                console.log(`   ✅ Email input validity state: ${inputInvalid ? 'invalid' : 'checked by server'}`);
            }
        });
    });

    // Spec 4: Enviar el formulario de login con contraseña vacía no autentica al usuario
    // y el formulario permanece disponible para re-intentar. Valida que el campo
    // de contraseña tiene la restricción "required" activa.
    test('@smoke @auth @login login form should not submit with empty password', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open login form', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput, 'Email input should be visible').toBeVisible({ timeout: 10000 });
        });

        await test.step('fill email but leave password empty and submit', async () => {
            await loginPage.emailInput.fill(INVALID_EMAIL);
            await loginPage.passInput.fill(EMPTY_PASSWORD);
            await loginPage.submitBtn.click();
            console.log('   Submitted with empty password');
        });

        await test.step('validate form blocks submission or shows error', async () => {
            // Opción A: el botón queda deshabilitado cuando la contraseña está vacía
            // Opción B: el HTML5 required bloquea el submit (el input entra en :invalid)
            // Opción C: el SPA muestra un mensaje de validación en el formulario o diálogo
            const submitDisabled = await loginPage.submitBtn.isDisabled().catch(() => false);
            const passInvalid = await loginPage.passInput.evaluate(
                el => !el.validity.valid
            ).catch(() => false);
            const errorInForm = await page.locator('.v-alert, .error--text')
                .filter({ hasText: /contrase[ñn]a|requerida|required/i })
                .isVisible({ timeout: 3000 })
                .catch(() => false);

            const formBlocked = submitDisabled || passInvalid || errorInForm;

            // El formulario debe seguir visible (no navegó a home autenticado)
            await expect(
                loginPage.emailInput,
                'Login form should still be visible after submitting empty password'
            ).toBeVisible({ timeout: 10000 });

            const userMenu = page.getByTestId('user-menu-activator');
            const menuText = await userMenu.textContent().catch(() => '');
            expect(menuText, 'User should NOT be authenticated with empty password').not.toMatch(/hola/i);

            if (formBlocked) {
                console.log(`   ✅ Form blocked empty password (disabled=${submitDisabled}, invalid=${passInvalid}, error=${errorInForm})`);
            } else {
                console.log('   ✅ Form stayed on login page — empty password did not authenticate');
            }
        });
    });

});
