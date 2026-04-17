const { expect } = require('@playwright/test');

/**
 * Genera un email único por ejecución de test.
 * Usa @mailinator.com — cualquier dirección en este dominio existe automáticamente
 * y su inbox es público en mailinator.com (no requiere configuración adicional).
 *
 * Formato: ef.qa.reg.<timestamp>.<random4>@mailinator.com
 * Ejemplo: ef.qa.reg.1749823456789.0342@mailinator.com
 */
function generateTestEmail() {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 9999).toString().padStart(4, '0');
  return `ef.qa.reg.${timestamp}.${random}@mailinator.com`;
}

/**
 * Genera un número de teléfono mexicano de 10 dígitos con lada real.
 * Usa ladas de las ciudades más activas en EnviaFlores para evitar
 * rechazos por formato inválido en el formulario.
 */
function generateMexicanPhone() {
  const ladas = ['55', '81', '33', '222', '664', '442', '998', '477'];
  const lada = ladas[Math.floor(Math.random() * ladas.length)];
  const remainingDigits = 10 - lada.length;
  const remaining = Math.floor(Math.random() * Math.pow(10, remainingDigits))
    .toString()
    .padStart(remainingDigits, '0');
  return `${lada}${remaining}`;
}

class RegisterPage {
  constructor(page) {
    this.page = page;

    // ── Activador del menú de usuario (mismo que LoginPage) ──────────────
    this.userMenuBtn = page.getByTestId('user-menu-activator');
    this.userMenuBtnByAttr = page.locator('[test-id="user-menu-activator"]').first();
    this.userMenuBtnFallback = page.getByRole('button', { name: /abrir el menú/i });

    // ── Opción "Crear cuenta" en el menú desplegable (segunda opción) ────
    this.createAccountOption = page.getByRole('option', { name: /^Crear cuenta$/i }).first();
    this.createAccountTestId = page.getByTestId('user-menu-register');
    this.createAccountInOverlay = page
      .locator('.v-overlay__content:visible')
      .getByText(/^Crear cuenta$/i)
      .first();

    // ── Campos del formulario de registro ────────────────────────────────
    // El formulario vive dentro de un dialog/overlay — se accede tras "Crear cuenta"
    this.registrationDialog = page
      .getByRole('dialog')
      .filter({ hasText: /crear cuenta|crea tu cuenta|regístrate/i })
      .first();

    this.nombreInput = page.getByRole('textbox', { name: /^nombre$/i }).first();
    this.apellidoInput = page.getByRole('textbox', { name: /^apellido$/i }).first();

    // "¿Cómo nos referimos a ti?" — puede ser Vuetify select (combobox) o radio buttons
    this.pronounCombobox = page
      .getByRole('combobox')
      .filter({ hasText: /referimos|pronombre|género|él|ella/i })
      .first();
    this.pronounComboboxByLabel = page.locator('[id*="pronoun"], [id*="gender"], [id*="refer"]').first();
    // Locator genérico: primer combobox dentro del dialog (suele ser el campo de género)
    this.pronounFirstCombobox = page.locator('.v-select, [role="combobox"]').first();

    this.emailInput = page
      .getByRole('textbox', { name: /correo electrónico/i })
      .first();
    this.telefonoInput = page
      .getByRole('textbox', { name: /tel[eé]fono/i })
      .first();
    this.passwordInput = page
      .getByRole('textbox', { name: /contrase[ñn]a/i })
      .first();

    // ── Botón de submit ───────────────────────────────────────────────────
    this.submitBtn = page
      .getByRole('button', { name: /^Crear cuenta$/i })
      .first();
    this.submitBtnFallback = page
      .getByRole('button', { name: /registrar|continuar|crear/i })
      .first();

    // ── Indicadores de resultado ──────────────────────────────────────────
    // Registro exitoso: el menú de usuario muestra "Hola {nombre}"
    this.userMenuActivator = page.getByTestId('user-menu-activator');
    // Error: email ya registrado
    this.emailAlreadyUsedError = page.getByText(/ya está registrado|correo ya existe|cuenta existente|ya tiene una cuenta/i).first();
    // Error genérico de formulario
    this.formError = page.locator('.v-alert, .v-field--error, .text-error').first();
  }

  // ── Helpers de navegación al formulario ───────────────────────────────

  async getVisibleUserMenuActivator() {
    if (await this.userMenuBtn.isVisible().catch(() => false)) return this.userMenuBtn;
    if (await this.userMenuBtnByAttr.isVisible().catch(() => false)) return this.userMenuBtnByAttr;
    return this.userMenuBtnFallback;
  }

  /**
   * Abre el menú de usuario y hace clic en "Crear cuenta".
   * Retry automático si el overlay no aparece en el primer intento.
   */
  async openCreateAccountForm() {
    const activator = await this.getVisibleUserMenuActivator();
    await expect(activator, 'User menu activator should be visible').toBeVisible({ timeout: 15000 });

    for (let attempt = 0; attempt < 3; attempt++) {
      await activator.click({ timeout: 5000 }).catch(async () => {
        await activator.click({ force: true }).catch(() => {});
      });
      await this.page.waitForTimeout(350);

      // Buscar "Crear cuenta" en el overlay abierto
      if (await this.createAccountOption.isVisible({ timeout: 4000 }).catch(() => false)) {
        await this.createAccountOption.click();
        return;
      }
      if (await this.createAccountTestId.isVisible({ timeout: 2000 }).catch(() => false)) {
        await this.createAccountTestId.click();
        return;
      }
      if (await this.createAccountInOverlay.isVisible({ timeout: 2000 }).catch(() => false)) {
        await this.createAccountInOverlay.click();
        return;
      }
    }

    throw new Error('Could not open "Crear cuenta" form from user menu after 3 attempts.');
  }

  /**
   * Selecciona una opción en el campo "¿Cómo nos referimos a ti?".
   * Intenta Vuetify combobox (abre overlay → primera opción) y radio buttons.
   * Si el campo no se encuentra, continúa sin error (puede ser opcional).
   */
  async selectPronouns() {
    // Estrategia 1: buscar el combobox/select de Vuetify por label o atributo
    const comboLocators = [this.pronounCombobox, this.pronounComboboxByLabel];
    for (const locator of comboLocators) {
      if (await locator.isVisible({ timeout: 2000 }).catch(() => false)) {
        await locator.click();
        await this.page.waitForTimeout(300);
        const firstOption = this.page
          .locator('.v-overlay__content:visible .v-list-item, .v-overlay__content:visible [role="option"]')
          .first();
        if (await firstOption.isVisible({ timeout: 3000 }).catch(() => false)) {
          await firstOption.click();
          console.log('   ✅ Pronombre seleccionado (opción 1 del combobox)');
          return true;
        }
        await this.page.keyboard.press('Escape').catch(() => {});
      }
    }

    // Estrategia 2: radio buttons
    const radioGroup = this.page.getByRole('radio').first();
    if (await radioGroup.isVisible({ timeout: 2000 }).catch(() => false)) {
      await radioGroup.click();
      console.log('   ✅ Pronombre seleccionado (radio button)');
      return true;
    }

    // Estrategia 3: cualquier combobox visible en el formulario de registro
    // (útil si el label varía entre envs)
    const anyCombobox = this.page
      .getByRole('combobox')
      .first();
    if (await anyCombobox.isVisible({ timeout: 2000 }).catch(() => false)) {
      await anyCombobox.click();
      await this.page.waitForTimeout(300);
      const firstOpt = this.page
        .locator('.v-overlay__content:visible .v-list-item')
        .first();
      if (await firstOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await firstOpt.click();
        console.log('   ✅ Pronombre seleccionado (combobox genérico)');
        return true;
      }
      await this.page.keyboard.press('Escape').catch(() => {});
    }

    console.log('   ⚠️  Campo "¿Cómo nos referimos a ti?" no encontrado — continuando sin selección');
    return false;
  }

  /**
   * Llena todos los campos del formulario de registro.
   * @param {{ nombre: string, apellido: string, email: string, telefono: string, password: string }} data
   */
  async fillForm({ nombre, apellido, email, telefono, password }) {
    await expect(
      this.nombreInput,
      'Registration form should be open: "Nombre" input not visible'
    ).toBeVisible({ timeout: 15000 });

    await this.nombreInput.fill(nombre);
    await this.apellidoInput.fill(apellido);
    await this.selectPronouns();
    await this.emailInput.fill(email);
    await this.telefonoInput.fill(telefono);
    await this.passwordInput.fill(password);
  }

  /**
   * Hace clic en el botón de submit del formulario.
   */
  async submit() {
    const btn = (await this.submitBtn.isVisible({ timeout: 3000 }).catch(() => false))
      ? this.submitBtn
      : this.submitBtnFallback;

    await expect(btn, 'Submit button should be visible and enabled').toBeVisible({ timeout: 5000 });
    await expect(btn).toBeEnabled({ timeout: 5000 });
    await btn.click();
  }

  /**
   * Valida que el registro fue exitoso: el menú de usuario muestra "Hola".
   * La cuenta queda autenticada inmediatamente tras el registro (sin verificación de email).
   */
  async expectRegisteredAndLoggedIn() {
    await expect
      .poll(
        async () => {
          const text = (
            (await this.userMenuActivator.textContent().catch(() => '')) || ''
          ).toLowerCase();
          return text.includes('hola');
        },
        {
          timeout: 20000,
          message: 'User menu should show "Hola" after successful registration',
        }
      )
      .toBeTruthy();
  }
}

module.exports = { RegisterPage, generateTestEmail, generateMexicanPhone };
