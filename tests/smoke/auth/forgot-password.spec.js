const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de forgot password en smoke para el modulo de auth.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

// Email registrado en el sistema QA — debe existir para que el envío no falle.
const REGISTERED_EMAIL = process.env.EF_USER || 'enviafloresQA@mailinator.com';
// Email garantizado como no registrado — formato válido pero dominio/usuario inexistente.
const UNREGISTERED_EMAIL = 'usuario.inexistente.smoke@enviaflores-qa-test.com';

test.describe('Recuperación de Contraseña (UI)', () => {

    // Spec 1: El formulario de login expone el link "¿Olvidaste tu contraseña?".
    // Al hacer click, el login dialog es reemplazado por el dialog de "Restablecer
    // contraseña" con un campo de correo y el botón "Enviar enlace".
    // Valida que el flujo de recuperación es accesible desde el punto de entrada de login.
    test('@smoke @auth @password forgot password link opens reset dialog', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('navigate to home and open login form', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput, 'Login form should be visible').toBeVisible({ timeout: 10000 });
            console.log('   Login form abierto');
        });

        await test.step('validate "¿Olvidaste tu contraseña?" link is visible', async () => {
            // El link de recuperación debe estar visible dentro del formulario de login.
            await expect(
                loginPage.forgotPasswordLink,
                '"¿Olvidaste tu contraseña?" link should be visible in the login form'
            ).toBeVisible({ timeout: 5000 });
            console.log('   ✅ Link "¿Olvidaste tu contraseña?" visible');
        });

        await test.step('click link and validate reset password dialog appears', async () => {
            await loginPage.forgotPasswordLink.click();

            // El dialog de login se reemplaza por el de "Restablecer contraseña".
            await expect(
                loginPage.resetPasswordDialog,
                'Reset password dialog should appear after clicking the forgot link'
            ).toBeVisible({ timeout: 10000 });
            console.log('   ✅ Dialog "Restablecer contraseña" visible');
        });

        await test.step('validate reset form has email input and send button', async () => {
            // El dialog debe tener un campo de correo y el botón de acción.
            await expect(
                loginPage.resetEmailInput,
                'Email input should be visible in the reset password dialog'
            ).toBeVisible({ timeout: 5000 });

            await expect(
                loginPage.sendResetLinkBtn,
                '"Enviar enlace" button should be visible in the reset password dialog'
            ).toBeVisible({ timeout: 5000 });

            console.log('   ✅ Email input y botón "Enviar enlace" visibles');
        });
    });

    // Spec 2: Enviar el formulario de recuperación con un correo registrado en el sistema
    // cierra el dialog silenciosamente (sin mensaje de confirmación — comportamiento de
    // seguridad: el SPA no revela si el email existe o no). Valida que no aparece un
    // error y que el usuario no es redirigido a un estado de fallo.
    test('@smoke @auth @password submitting reset form with registered email closes dialog silently', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open forgot password dialog', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput).toBeVisible({ timeout: 10000 });
            await loginPage.forgotPasswordLink.click();
            await expect(loginPage.resetPasswordDialog).toBeVisible({ timeout: 10000 });
            console.log(`   Dialog abierto`);
        });

        await test.step(`fill registered email and submit`, async () => {
            await loginPage.resetEmailInput.fill(REGISTERED_EMAIL);
            await loginPage.sendResetLinkBtn.click();
            console.log(`   Enviado: ${REGISTERED_EMAIL}`);
        });

        await test.step('validate dialog closes without error (silent success)', async () => {
            // El SPA cierra el dialog silenciosamente al recibir respuesta 2xx del API.
            // No muestra mensaje de confirmación (seguridad: no revela si el email existe).
            // Validamos que: el dialog se cierra Y no aparece el dialog de "no encontramos".
            await expect(
                loginPage.resetPasswordDialog,
                'Reset password dialog should close after submitting a registered email'
            ).not.toBeVisible({ timeout: 15000 });

            // No debe aparecer el error de "correo no encontrado"
            const errorDialogVisible = await loginPage.emailNotFoundDialog.isVisible({ timeout: 3000 }).catch(() => false);
            expect(
                errorDialogVisible,
                'Error dialog should NOT appear after submitting a registered email'
            ).toBe(false);

            console.log('   ✅ Dialog cerrado sin error — enlace de recuperación enviado');
        });
    });

    // Spec 3: Enviar el formulario de recuperación con un correo no registrado muestra
    // el mismo dialog de error "No encontramos este correo" que aparece en el login
    // (flujo compartido del SPA). Valida que el usuario recibe feedback claro y tiene
    // la opción de reintentar o crear una cuenta.
    test('@smoke @auth @password submitting reset form with unregistered email shows error dialog', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open forgot password dialog', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput).toBeVisible({ timeout: 10000 });
            await loginPage.forgotPasswordLink.click();
            await expect(loginPage.resetPasswordDialog).toBeVisible({ timeout: 10000 });
        });

        await test.step(`fill unregistered email and submit`, async () => {
            await loginPage.resetEmailInput.fill(UNREGISTERED_EMAIL);
            await loginPage.sendResetLinkBtn.click();
            console.log(`   Enviado: ${UNREGISTERED_EMAIL}`);
        });

        await test.step('validate "no encontramos este correo" error dialog appears', async () => {
            // El SPA muestra el mismo dialog de error que usa el login para email inexistente:
            // "No encontramos este correo" + botón "Intentar de nuevo".
            await expect(
                loginPage.retryBtn,
                '"Intentar de nuevo" button should appear after submitting an unregistered email'
            ).toBeVisible({ timeout: 20000 });

            const errorTitleVisible = await page.getByText(/no encontramos este correo/i).first()
                .isVisible({ timeout: 3000 }).catch(() => false);
            console.log(`   ✅ Error dialog visible${errorTitleVisible ? ': "No encontramos este correo"' : ' (retry button present)'}`);
        });

        await test.step('validate "Intentar de nuevo" returns to reset form', async () => {
            // El botón debe permitir volver a intentar sin recargar la página.
            await loginPage.retryBtn.click();
            await page.waitForTimeout(1000);

            // Tras reintentar, debería volver al dialog de restablecer o al de login
            const resetDialogBack = await loginPage.resetPasswordDialog.isVisible({ timeout: 5000 }).catch(() => false);
            const loginFormBack = await loginPage.emailInput.isVisible({ timeout: 3000 }).catch(() => false);

            expect(
                resetDialogBack || loginFormBack,
                '"Intentar de nuevo" should return user to the reset form or login form'
            ).toBe(true);

            console.log(`   ✅ "Intentar de nuevo": resetDialog=${resetDialogBack}, loginForm=${loginFormBack}`);
        });
    });

    // Spec 4: El formulario de recuperación valida el campo de email antes de enviar.
    // Correo vacío o malformado (sin @) muestra el campo en estado de error (v-field--error)
    // sin hacer un request al servidor. El botón "Enviar enlace" no está deshabilitado,
    // pero la validación del SPA bloquea el envío.
    test('@smoke @auth @password reset form validates email field before submission', async ({ page }) => {
        test.setTimeout(60000);
        const loginPage = new LoginPage(page);

        await test.step('open forgot password dialog', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await loginPage.openUserMenu();
            await loginPage.clickLoginEntry();
            await expect(loginPage.emailInput).toBeVisible({ timeout: 10000 });
            await loginPage.forgotPasswordLink.click();
            await expect(loginPage.resetPasswordDialog).toBeVisible({ timeout: 10000 });
        });

        await test.step('submit with empty email and validate field error', async () => {
            // Dejar el campo vacío y hacer click en "Enviar enlace".
            // El SPA aplica v-field--error directamente en el wrapper del campo.
            // Nota: no usamos .filter({ has: resetEmailInput }) porque ese locator ya
            // está encadenado al dialog — buscamos directamente en el dialog.
            await loginPage.resetEmailInput.fill('');
            await loginPage.sendResetLinkBtn.click();
            await page.waitForTimeout(800);

            const emailFieldError = loginPage.resetPasswordDialog.locator('.v-field--error').first();
            const htmlInvalid = await loginPage.resetEmailInput.evaluate(el => !el.validity.valid).catch(() => false);
            const fieldErrorVisible = await emailFieldError.isVisible({ timeout: 3000 }).catch(() => false);

            expect(
                fieldErrorVisible || htmlInvalid,
                'Email field should show error state (v-field--error) or be HTML-invalid when empty'
            ).toBe(true);

            // El dialog de restablecer debe seguir abierto (no navegó al error de "no encontramos")
            await expect(
                loginPage.resetPasswordDialog,
                'Reset dialog should remain open after submitting empty email'
            ).toBeVisible({ timeout: 5000 });

            console.log(`   ✅ Vacío → error (fieldError=${fieldErrorVisible}, htmlInvalid=${htmlInvalid})`);
        });

        await test.step('submit with malformed email and validate field error', async () => {
            // Email sin @ → Vuetify aplica v-field--error en el wrapper del campo.
            await loginPage.resetEmailInput.fill('esto-no-es-un-email');
            await loginPage.sendResetLinkBtn.click();
            await page.waitForTimeout(800);

            const emailFieldError = loginPage.resetPasswordDialog.locator('.v-field--error').first();
            const htmlInvalid = await loginPage.resetEmailInput.evaluate(el => !el.validity.valid).catch(() => false);
            const fieldErrorVisible = await emailFieldError.isVisible({ timeout: 3000 }).catch(() => false);

            expect(
                fieldErrorVisible || htmlInvalid,
                'Email field should show error state (v-field--error) or be HTML-invalid for malformed email'
            ).toBe(true);

            await expect(
                loginPage.resetPasswordDialog,
                'Reset dialog should remain open after submitting malformed email'
            ).toBeVisible({ timeout: 5000 });

            console.log(`   ✅ Malformado → error (fieldError=${fieldErrorVisible}, htmlInvalid=${htmlInvalid})`);
        });
    });

});
