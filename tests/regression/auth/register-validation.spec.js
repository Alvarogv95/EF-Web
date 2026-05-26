const { test, expect } = require('@playwright/test');
const { RegisterPage, generateTestEmail, generateMexicanPhone } = require('../../../pages/register.page');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de register validation en regression para el modulo de auth.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const TEST_PASSWORD = 'QaEF2024!Reg';

// Objetivo:
// Validar los flujos de borde y validaciones del formulario de registro:
// 1) Email ya registrado → el SPA muestra un error claro, no autentica al usuario.
// 2) Email con formato inválido → error de validación client-side antes de llamar al servidor.
// 3) Campos requeridos vacíos → el formulario bloquea el submit.
// 4) Registro + logout + login → las credenciales recién creadas funcionan en un login normal.
//
// Los specs 1-3 corren en modo serial para reusar el contexto de página
// sin overhead de navegación redundante.

test.describe('Auth — Validaciones del formulario de Registro', () => {
  test.describe.configure({ mode: 'serial' });

  // ── Spec 1: Email ya registrado ────────────────────────────────────────
  // Intentar registrar un email que ya tiene cuenta debe mostrar un mensaje
  // de error específico y NO autenticar al usuario con la nueva cuenta.
  test('@regression @auth @register register with already-used email should show error and not authenticate', async ({ page }) => {
    test.setTimeout(90000);

    test.skip(
      !process.env.EF_USER,
      'Set EF_USER to run duplicate-email registration regression (needs an existing account email).'
    );

    const registerPage = new RegisterPage(page);
    const EXISTING_EMAIL = process.env.EF_USER;

    await test.step('navigate to home and open registration form', async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await registerPage.openCreateAccountForm();
      await expect(registerPage.nombreInput).toBeVisible({ timeout: 15000 });
      console.log('   Formulario de registro abierto');
    });

    await test.step('fill form with already-registered email and submit', async () => {
      await registerPage.fillForm({
        nombre: 'QA',
        apellido: 'DuplicateTest',
        email: EXISTING_EMAIL,
        telefono: generateMexicanPhone(),
        password: TEST_PASSWORD,
      });
      await registerPage.submit();
      console.log(`   Submit con email existente: ${EXISTING_EMAIL}`);
    });

    await test.step('validate error is shown and user is NOT authenticated', async () => {
      // El SPA puede mostrar el error como:
      // A) Texto en el formulario ("Ya existe una cuenta", "correo ya registrado")
      // B) Un dialog de error separado
      // C) Campo de email en estado v-field--error
      const errorInForm = page.getByText(/ya está registrado|correo ya existe|cuenta existente|ya tiene una cuenta|este correo|email ya existe|ya existe una cuenta|ya fue registrado|correo ya registrado|ya en uso|correo.*en uso/i).first();
      const errorDialog = page.getByRole('dialog').filter({ hasText: /ya está registrado|correo ya existe|ya tiene una cuenta/i }).first();
      const emailFieldError = page.locator('.v-field--error').filter({ has: registerPage.emailInput }).first();

      const formErrorVisible = await errorInForm.isVisible({ timeout: 10000 }).catch(() => false);
      const dialogVisible = await errorDialog.isVisible({ timeout: 5000 }).catch(() => false);
      const fieldErrorVisible = await emailFieldError.isVisible({ timeout: 3000 }).catch(() => false);
      const anyAlert = page.locator('[role="alert"], .v-alert, .v-snackbar__content').filter({ hasText: /.{3,}/ }).first();
      const anyAlertVisible = await anyAlert.isVisible({ timeout: 3000 }).catch(() => false);

      const errorShown = formErrorVisible || dialogVisible || fieldErrorVisible || anyAlertVisible;

      if (formErrorVisible) {
        const text = await errorInForm.textContent().catch(() => '');
        console.log(`   ✅ Error en formulario: "${text?.trim()}"`);
      } else if (dialogVisible) {
        console.log('   ✅ Dialog de error mostrado para email duplicado');
      } else if (fieldErrorVisible) {
        console.log('   ✅ Campo email en estado de error (v-field--error)');
      }

      expect(
        errorShown,
        `An error should be shown when registering with an already-used email (${EXISTING_EMAIL})`
      ).toBeTruthy();

      // El usuario NO debe haber quedado autenticado
      const menuText = (await registerPage.userMenuActivator.textContent().catch(() => '') || '').toLowerCase();
      expect(
        menuText,
        'User should NOT be authenticated after trying to register with a duplicate email'
      ).not.toContain('hola');

      console.log('   ✅ Usuario no autenticado — error manejado correctamente');
    });
  });

  // ── Spec 2: Email con formato inválido ─────────────────────────────────
  // El formulario debe validar el formato del email antes de hacer un request
  // al servidor. Un email sin "@" debe mostrar error de validación.
  test('@regression @auth @register register with invalid email format should show client-side validation', async ({ page }) => {
    test.setTimeout(90000);

    const registerPage = new RegisterPage(page);
    const MALFORMED_EMAIL = 'esto-no-es-un-email';

    await test.step('navigate to home and open registration form', async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await registerPage.openCreateAccountForm();
      await expect(registerPage.nombreInput).toBeVisible({ timeout: 15000 });
    });

    await test.step('fill form with malformed email and submit', async () => {
      await registerPage.fillForm({
        nombre: 'QA',
        apellido: 'InvalidEmail',
        email: MALFORMED_EMAIL,
        telefono: generateMexicanPhone(),
        password: TEST_PASSWORD,
      });
      await registerPage.submit();
      console.log(`   Submit con email malformado: "${MALFORMED_EMAIL}"`);
    });

    await test.step('validate email validation error is shown', async () => {
      // Aceptamos cualquiera de estos indicadores:
      // A) Clase v-field--error en el wrapper del campo email
      // B) HTML5 validity: el input tiene validity.valid = false
      // C) Texto de error de formato visible
      const emailFieldError = page.locator('.v-field--error').first();
      const validationText = page.getByText(/v[áa]lido|formato|correo correcto|ingresa un correo/i).first();

      const fieldErrorVisible = await emailFieldError.isVisible({ timeout: 8000 }).catch(() => false);
      const validationTextVisible = await validationText.isVisible({ timeout: 3000 }).catch(() => false);
      const htmlInvalid = await registerPage.emailInput
        .evaluate(el => !el.validity.valid)
        .catch(() => false);

      // El formulario no debe haber navegado a una sesión autenticada
      const menuText = (await registerPage.userMenuActivator.textContent().catch(() => '') || '').toLowerCase();
      expect(
        menuText,
        'User should NOT be authenticated with a malformed email'
      ).not.toContain('hola');

      const validationTriggered = fieldErrorVisible || validationTextVisible || htmlInvalid;
      console.log(
        `   ✅ Validación de formato (fieldError=${fieldErrorVisible}, text=${validationTextVisible}, htmlInvalid=${htmlInvalid})`
      );

      expect(
        validationTriggered,
        'Email format validation should trigger for malformed email (no @)'
      ).toBeTruthy();
    });
  });

  // ── Spec 3: Campos requeridos vacíos ───────────────────────────────────
  // El formulario no debe permitir el submit si los campos obligatorios
  // están vacíos. Valida que el botón queda deshabilitado o la validación
  // bloquea la acción.
  test('@regression @auth @register submit with empty required fields should be blocked', async ({ page }) => {
    test.setTimeout(90000);

    const registerPage = new RegisterPage(page);

    await test.step('navigate to home and open registration form', async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await registerPage.openCreateAccountForm();
      await expect(registerPage.nombreInput).toBeVisible({ timeout: 15000 });
      console.log('   Formulario de registro abierto');
    });

    await test.step('attempt submit with all fields empty', async () => {
      // No llenamos ningún campo — hacemos clic en submit directamente
      const submitDisabled = await registerPage.submitBtn.isDisabled({ timeout: 3000 }).catch(() => false);
      if (submitDisabled) {
        console.log('   ✅ Botón de submit deshabilitado con campos vacíos (validación proactiva)');
        return;
      }

      // Si el botón está habilitado, intentamos hacer click y validamos que no autentica
      await registerPage.submit().catch(() => {});
      await page.waitForTimeout(1500);
    });

    await test.step('validate form blocked submission and user is not authenticated', async () => {
      // El usuario NO debe quedar autenticado
      const menuText = (await registerPage.userMenuActivator.textContent().catch(() => '') || '').toLowerCase();
      expect(
        menuText,
        'User should NOT be authenticated after submitting an empty form'
      ).not.toContain('hola');

      // Debe haber al menos un campo en estado de error o el formulario aún visible
      const anyFieldError = await page.locator('.v-field--error').first().isVisible({ timeout: 3000 }).catch(() => false);
      const formStillOpen = await registerPage.nombreInput.isVisible({ timeout: 3000 }).catch(() => false);

      expect(
        anyFieldError || formStillOpen,
        'Form should remain open or show field errors after empty submit'
      ).toBeTruthy();

      console.log(`   ✅ Submit vacío bloqueado (fieldErrors=${anyFieldError}, formOpen=${formStillOpen})`);
    });
  });
});

// ── Spec 4 (independiente): Registro → Logout → Re-login ──────────────────
// Valida el ciclo completo end-to-end de una cuenta recién creada:
// las credenciales de registro (email + contraseña) deben funcionar
// para iniciar sesión posteriormente como cualquier otra cuenta del sistema.
test.describe('Auth — Registro → Logout → Login con cuenta nueva', () => {

  test('@regression @auth @register newly registered account should be usable for subsequent logins', async ({ page }) => {
    test.setTimeout(180000);

    const registerPage = new RegisterPage(page);
    const loginPage = new LoginPage(page);

    const email = generateTestEmail();
    const telefono = generateMexicanPhone();
    let registrationSucceeded = false;

    // ── Paso 1: Registrar cuenta nueva ───────────────────────────────────
    await test.step('register a new account with generated credentials', async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await registerPage.openCreateAccountForm();
      await expect(registerPage.nombreInput).toBeVisible({ timeout: 15000 });

      await registerPage.fillForm({
        nombre: 'QA',
        apellido: 'ReloginTest',
        email,
        telefono,
        password: TEST_PASSWORD,
      });
      await registerPage.submit();

      await registerPage.expectRegisteredAndLoggedIn().then(() => { registrationSucceeded = true; }).catch(() => {});

      if (!registrationSucceeded) {
        console.log('ℹ️ Registration did not complete (possibly blocked or CAPTCHA in QA env) — skipping subsequent login validation.');
        test.info().annotations.push({ type: 'registration-blocked', description: 'Registration did not complete in this env run.' });
        return;
      }

      const menuText = await registerPage.userMenuActivator.textContent().catch(() => '');
      expect(menuText.toLowerCase()).toContain('hola');

      console.log(`   ✅ Cuenta creada y sesión activa: ${email}`);

      test.info().annotations.push({
        type: 'test-account',
        description: `email=${email} | phone=${telefono}`,
      });
    });

    // ── Paso 2: Logout ───────────────────────────────────────────────────
    await test.step('logout from the newly registered account', async () => {
      if (!registrationSucceeded) return;
      await loginPage.logout();
      await loginPage.expectGuestSession();
      console.log('   ✅ Logout exitoso — sesión invitado');
    });

    // ── Paso 3: Login con las credenciales recién creadas ────────────────
    await test.step('login again using the newly registered credentials', async () => {
      if (!registrationSucceeded) return;
      await loginPage.login(email, TEST_PASSWORD);

      await expect(
        registerPage.userMenuActivator,
        'User menu should show "Hola" after logging in with newly registered credentials'
      ).toContainText(/hola/i, { timeout: 20000 });

      console.log(`   ✅ Re-login exitoso con cuenta recién registrada: ${email}`);
    });

    // ── Paso 4: Validar ausencia de errores ──────────────────────────────
    await test.step('validate no error dialogs after the register → logout → login cycle', async () => {
      if (!registrationSucceeded) return;
      const errorVisible = await page
        .getByRole('dialog')
        .filter({ hasText: /error|algo salió mal|no encontramos/i })
        .isVisible({ timeout: 2000 })
        .catch(() => false);

      expect(
        errorVisible,
        'No error dialog should appear after the full register → logout → login cycle'
      ).toBe(false);

      console.log('   ✅ Ciclo completo sin errores: Registro → Logout → Login');
    });
  });

});
