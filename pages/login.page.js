const { expect } = require('@playwright/test');
const { catalogPath } = require('../helpers/routes.helper');
class LoginPage {
  constructor(page) {
    this.page = page;

    this.openMenuBtn = page.getByTestId('user-menu-activator');
    this.menuFallbackBtn = page.getByRole('button', { name: /abrir el menú/i });
    this.loginLink = page.getByTestId('user-menu-login');
    this.loginOption = page.getByRole('option', { name: /^Iniciar sesión$/i }).first();
    this.loginTextOption = page.getByText(/^Iniciar sesión$/i).first();
    this.loginLinkFallback = page.locator('.v-overlay__content:visible').last().getByText(/^Iniciar sesión$/i);
    this.emailInput = page.getByRole('textbox', { name: /correo electrónico/i });
    this.passInput = page.getByRole('textbox', { name: /contraseña/i });
    this.submitBtn = page.getByRole('button', { name: /^Iniciar sesión$/i });
    this.logoutOption = page.getByRole('option', { name: /cerrar sesi[oó]n/i }).first();
    this.logoutTextOption = page.getByText(/^Cerrar sesión$/i).first();
    this.logoutEntry = page.locator('.v-overlay__content:visible').last().getByText(/cerrar sesi[oó]n/i).first();
    this.notificationsDialog = page
      .getByRole('dialog')
      .filter({ hasText: /Activa las notificaciones/i })
      .first();
    this.notificationsDialogDismissBtn = this.notificationsDialog.getByRole('button', { name: /Quizá después/i }).first();
    this.dismissNotificationsBtn = page.getByRole('button', { name: /Quizá después/i }).first();
    this.cleverTapWrapper = page.locator('#wzrk_wrapper');
    this.cleverTapDismissBtn = page
      .locator(
        '#wzrk-cancel, #wzrk-close, #wzrk_wrapper button:has-text("Quizá después"), #wzrk_wrapper button:has-text("No gracias"), #wzrk_wrapper [aria-label*="cerrar" i], #wzrk_wrapper [aria-label*="close" i]'
      )
      .first();

    // --- Recuperación de contraseña ---
    // Link "¿Olvidaste tu contraseña?" dentro del formulario de login (es un SPAN, no un link).
    this.forgotPasswordLink = page.getByText(/olvidaste tu contrase[ñn]a/i).first();
    // Dialog de "Restablecer contraseña" que aparece tras hacer click en el link anterior.
    this.resetPasswordDialog = page.getByRole('dialog').filter({ hasText: /restablecer contrase[ñn]a/i });
    // Input de email dentro del dialog de restablecer (único textbox en ese dialog).
    this.resetEmailInput = this.resetPasswordDialog.getByRole('textbox').first();
    // Botón para enviar el enlace de recuperación.
    this.sendResetLinkBtn = this.resetPasswordDialog.getByRole('button', { name: /enviar enlace/i });
    // Dialog de error "No encontramos este correo" (aparece para email no registrado,
    // tanto en login como en recuperación de contraseña).
    this.emailNotFoundDialog = page.getByRole('dialog').filter({ hasText: /no encontramos este correo/i });
    this.retryBtn = page.getByRole('button', { name: /Intentar de nuevo/i });
  }

  async dismissBlockingOverlays() {
    if (await this.notificationsDialog.isVisible().catch(() => false)) {
      await this.notificationsDialogDismissBtn.click({ force: true }).catch(() => {});
      await this.page.waitForTimeout(250);
    }

    if (await this.dismissNotificationsBtn.isVisible().catch(() => false)) {
      await this.dismissNotificationsBtn.click().catch(() => {});
      await this.page.waitForTimeout(200);
    }

    if (await this.cleverTapWrapper.isVisible().catch(() => false)) {
      if (await this.cleverTapDismissBtn.isVisible().catch(() => false)) {
        await this.cleverTapDismissBtn.click().catch(() => {});
      } else {
        await this.page.keyboard.press('Escape').catch(() => {});
      }

      await this.page.waitForTimeout(200);
    }
  }

  async hasVisibleSessionEntry() {
    return Boolean(
      (await this.loginLink.isVisible().catch(() => false)) ||
      (await this.loginOption.isVisible().catch(() => false)) ||
      (await this.loginTextOption.isVisible().catch(() => false)) ||
      (await this.loginLinkFallback.isVisible().catch(() => false)) ||
      (await this.logoutOption.isVisible().catch(() => false)) ||
      (await this.logoutTextOption.isVisible().catch(() => false)) ||
      (await this.logoutEntry.isVisible().catch(() => false))
    );
  }

  async hasVisibleUserMenuActivator() {
    return Boolean(
      (await this.openMenuBtn.isVisible().catch(() => false)) ||
      (await this.menuFallbackBtn.isVisible().catch(() => false))
    );
  }

  async isErrorPageVisible() {
    const notFoundVisible = await this.page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
    const badGatewayVisible = await this.page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
    return notFoundVisible || badGatewayVisible;
  }

  async recoverUserMenuContextIfNeeded() {
    if (await this.hasVisibleUserMenuActivator()) {
      return;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const targetPath = attempt < 2 ? '/' : catalogPath;
      await this.page.goto(targetPath, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
      await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await this.dismissBlockingOverlays();

      if (await this.hasVisibleUserMenuActivator()) {
        return;
      }

      const onErrorPage = await this.isErrorPageVisible();
      if (!onErrorPage) {
        await this.page.waitForTimeout(300);
      }
    }
  }

  async isUserMenuOpen(activator) {
    const entriesVisible = await this.hasVisibleSessionEntry();
    if (entriesVisible) {
      return true;
    }

    // Firefox can keep aria-expanded as "true" after navigation/logout even when
    // the menu content is no longer rendered. We only trust the real visible entries.
    const expanded = await activator.getAttribute('aria-expanded').catch(() => null);
    return expanded === 'true' && (await this.hasVisibleSessionEntry());
  }

  async openUserMenu() {
    await this.dismissBlockingOverlays();
    await this.recoverUserMenuContextIfNeeded();

    const preferredActivator = await this.openMenuBtn.isVisible().catch(() => false)
      ? this.openMenuBtn
      : this.menuFallbackBtn;

    await expect(preferredActivator, 'The user menu activator is not visible').toBeVisible({ timeout: 15000 });
    await expect(preferredActivator, 'The user menu activator is not enabled').toBeEnabled({ timeout: 15000 });
    await this.dismissBlockingOverlays();

    if (await this.isUserMenuOpen(preferredActivator)) {
      return;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      await this.dismissBlockingOverlays();
      await preferredActivator.click({ timeout: 5000 });
      await this.page.waitForTimeout(250);

      if (await this.isUserMenuOpen(preferredActivator)) {
        return;
      }
    }

    await expect
      .poll(async () => this.hasVisibleSessionEntry(), {
        timeout: 5000,
      })
      .toBeTruthy();
  }

  async getLoginEntry() {
    if (await this.loginLink.isVisible().catch(() => false)) {
      return this.loginLink;
    }

    if (await this.loginOption.isVisible().catch(() => false)) {
      return this.loginOption;
    }

    if (await this.loginLinkFallback.isVisible().catch(() => false)) {
      return this.loginLinkFallback;
    }

    return this.loginTextOption;
  }

  async getLogoutEntry() {
    if (await this.logoutOption.isVisible().catch(() => false)) {
      return this.logoutOption;
    }

    if (await this.logoutEntry.isVisible().catch(() => false)) {
      return this.logoutEntry;
    }

    return this.logoutTextOption;
  }

  async clickLoginEntry() {
    const preferredLoginLink = await this.getLoginEntry();

    await expect(preferredLoginLink, 'The login entry is not visible in the user menu').toBeVisible({ timeout: 10000 });
    await preferredLoginLink.click();
  }

  async expectGuestSession() {
    await this.openUserMenu();

    let loginEntry = await this.getLoginEntry();
    const loginVisible = await loginEntry.isVisible().catch(() => false);

    if (!loginVisible) {
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.openUserMenu();
      loginEntry = await this.getLoginEntry();
    }

    await expect(loginEntry, 'The login entry should be visible for a guest session').toBeVisible({ timeout: 10000 });
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  async expectAuthenticatedSession() {
    await this.openUserMenu();

    let logoutEntry = await this.getLogoutEntry();
    let logoutVisible = await logoutEntry.isVisible().catch(() => false);

    if (!logoutVisible) {
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.dismissBlockingOverlays();
      await this.openUserMenu();
      logoutEntry = await this.getLogoutEntry();
      logoutVisible = await logoutEntry.isVisible().catch(() => false);
    }

    if (!logoutVisible) {
      await this.dismissBlockingOverlays();
      await this.openUserMenu();
      logoutEntry = await this.getLogoutEntry();
    }

    await expect(logoutEntry, 'The logout entry should be visible for an authenticated session').toBeVisible({ timeout: 10000 });
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  async login(email, password) {
    await this.page.goto('/', { waitUntil: 'domcontentloaded'});
    await this.page.waitForLoadState('networkidle').catch(() => {});

    await this.openUserMenu();
    await this.clickLoginEntry();
    
    await this.emailInput.fill(email);
    await this.passInput.fill(password);
    await this.submitBtn.click();
  }

  async logout() {
    await this.openUserMenu();
    const logoutEntry = await this.getLogoutEntry();

    const logoutVisible = await logoutEntry.isVisible().catch(() => false);
    if (!logoutVisible) {
      const loginEntry = await this.getLoginEntry();
      const isAlreadyGuest = await loginEntry.isVisible().catch(() => false);

      if (isAlreadyGuest) {
        await this.page.keyboard.press('Escape').catch(() => {});
        return false;
      }

      await expect(logoutEntry, 'The "Cerrar sesión" entry is not visible for the authenticated user').toBeVisible({ timeout: 10000 });
    }

    await logoutEntry.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    return true;
  }
}

module.exports = { LoginPage };
