const { expect } = require('@playwright/test');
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
  }

  async isUserMenuOpen(activator) {
    const expanded = await activator.getAttribute('aria-expanded').catch(() => null);
    if (expanded === 'true') {
      return true;
    }

    return Boolean(
      (await this.loginOption.isVisible().catch(() => false)) ||
      (await this.logoutOption.isVisible().catch(() => false)) ||
      (await this.loginLinkFallback.isVisible().catch(() => false)) ||
      (await this.logoutEntry.isVisible().catch(() => false))
    );
  }

  async openUserMenu() {
    const preferredActivator = await this.openMenuBtn.isVisible().catch(() => false)
      ? this.openMenuBtn
      : this.menuFallbackBtn;

    await expect(preferredActivator, 'The user menu activator is not visible').toBeVisible({ timeout: 15000 });
    await expect(preferredActivator, 'The user menu activator is not enabled').toBeEnabled({ timeout: 15000 });

    if (await this.isUserMenuOpen(preferredActivator)) {
      return;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      await preferredActivator.click();
      await this.page.waitForTimeout(250);

      if (await this.isUserMenuOpen(preferredActivator)) {
        return;
      }
    }

    await preferredActivator.click();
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

    const loginEntry = await this.getLoginEntry();
    await expect(loginEntry, 'The login entry should be visible for a guest session').toBeVisible({ timeout: 10000 });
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
