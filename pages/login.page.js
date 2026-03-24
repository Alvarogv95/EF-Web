const { expect } = require('@playwright/test');
class LoginPage {
  constructor(page) {
    this.page = page;

    this.openMenuBtn = page.getByRole('button', { name: /abrir el menú/i });
    this.loginLink = page.getByTestId('user-menu-login');
    this.emailInput = page.getByRole('textbox', { name: /correo electrónico/i });
    this.passInput = page.getByRole('textbox', { name: /contraseña/i });
    this.submitBtn = page.getByRole('button', { name: /^Iniciar sesión$/i });
  }

  async login(email, password) {
    await this.page.goto('/', { waitUntil: 'networkidle'});

    await expect(this.openMenuBtn, 'The button is not visible').toBeVisible({ timeout: 15000 });
    await expect(this.openMenuBtn, 'The button is not enabled').toBeEnabled({ timeout: 15000 });
    await this.openMenuBtn.click();

    await expect(this.loginLink, 'The button "Login" is not visible').toBeVisible({ timeout: 5000 })
    await expect(this.loginLink, 'The button "Login" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.loginLink.click();
    
    await this.emailInput.fill(email);
    await this.passInput.fill(password);
    await this.submitBtn.click();
  }
}

module.exports = { LoginPage };
