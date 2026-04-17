const { expect } = require('@playwright/test');
const t = require('../helpers/storefront.testids');

/**
 * SocialLoginPage
 * ──────────────────────────────────────────────────────────────────────────
 * Encapsula los botones de autenticación con terceros (Google, Facebook, Apple)
 * que aparecen dentro del modal de login.
 *
 * NextAuth renderiza cada proveedor como un <button> o <a> con el nombre del
 * proveedor. Los locators cubren variaciones de texto (con/sin "Continuar con").
 */
class SocialLoginPage {
  constructor(page) {
    this.page = page;

    // ── Google ────────────────────────────────────────────────────────────
    this.googleBtn = page.getByTestId(t.auth.socialGoogle).or(
      page.getByRole('button', { name: /continuar con google|google/i }).first()
    );
    this.googleLink = page
      .getByRole('link', { name: /continuar con google|google/i })
      .first();

    // ── Facebook ──────────────────────────────────────────────────────────
    this.facebookBtn = page.getByTestId(t.auth.socialFacebook).or(
      page.getByRole('button', { name: /continuar con facebook|facebook/i }).first()
    );
    this.facebookLink = page
      .getByRole('link', { name: /continuar con facebook|facebook/i })
      .first();

    // ── Apple ─────────────────────────────────────────────────────────────
    this.appleBtn = page.getByTestId(t.auth.socialApple).or(
      page.getByRole('button', { name: /continuar con apple|sign in with apple|apple/i }).first()
    );
    this.appleLink = page
      .getByRole('link', { name: /continuar con apple|sign in with apple|apple/i })
      .first();

    // ── Indicador de sesión activa ─────────────────────────────────────────
    this.userMenuActivator = page.getByTestId(t.auth.userMenuActivator);
  }

  /**
   * Devuelve el primer locator visible entre un botón y un link.
   * NextAuth puede renderizar los providers como <button> o <a> dependiendo
   * de la configuración del proveedor.
   */
  async getVisibleElement(btnLocator, linkLocator) {
    if (await btnLocator.isVisible({ timeout: 5000 }).catch(() => false)) return btnLocator;
    if (await linkLocator.isVisible({ timeout: 3000 }).catch(() => false)) return linkLocator;
    return null;
  }

  async clickGoogle() {
    const el = await this.getVisibleElement(this.googleBtn, this.googleLink);
    if (!el) throw new Error('Botón de Google no encontrado en el modal de login');
    await el.click();
  }

  async clickFacebook() {
    const el = await this.getVisibleElement(this.facebookBtn, this.facebookLink);
    if (!el) throw new Error('Botón de Facebook no encontrado en el modal de login');
    await el.click();
  }

  async clickApple() {
    const el = await this.getVisibleElement(this.appleBtn, this.appleLink);
    if (!el) throw new Error('Botón de Apple no encontrado en el modal de login');
    await el.click();
  }

  /**
   * Verifica que el usuario quedó autenticado (menú muestra "Hola").
   * Se usa después de que el OAuth se completó exitosamente.
   */
  async expectAuthenticated() {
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
          message: 'El menú de usuario debería mostrar "Hola" tras el login con OAuth',
        }
      )
      .toBeTruthy();
  }
}

module.exports = { SocialLoginPage };
