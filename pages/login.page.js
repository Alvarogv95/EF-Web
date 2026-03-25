const { expect } = require('@playwright/test');
class LoginPage {
  constructor(page) {
    this.page = page;

    this.openMenuBtn = page.getByTestId('user-menu-activator');
    this.menuFallbackBtn = page.getByRole('button', { name: /abrir el menú/i });
    this.loginLink = page.getByTestId('user-menu-login');
    this.loginLinkFallback = page.locator('.v-overlay__content:visible').last().getByText(/^Iniciar sesión$/i);
    this.emailInput = page.getByRole('textbox', { name: /correo electrónico/i });
    this.passInput = page.getByRole('textbox', { name: /contraseña/i });
    this.submitBtn = page.getByRole('button', { name: /^Iniciar sesión$/i });
  }

  async openUserMenu() {
    const preferredActivator = await this.openMenuBtn.isVisible().catch(() => false)
      ? this.openMenuBtn
      : this.menuFallbackBtn;

    await expect(preferredActivator, 'The user menu activator is not visible').toBeVisible({ timeout: 15000 });
    await expect(preferredActivator, 'The user menu activator is not enabled').toBeEnabled({ timeout: 15000 });
    await preferredActivator.click();
  }

  async clickLoginEntry() {
    const preferredLoginLink = await this.loginLink.isVisible().catch(() => false)
      ? this.loginLink
      : this.loginLinkFallback;

    await expect(preferredLoginLink, 'The login entry is not visible in the user menu').toBeVisible({ timeout: 10000 });
    await preferredLoginLink.click();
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
}

module.exports = { LoginPage };
