export class LoginPage {
  constructor(page) {
    this.page = page;

    this.openMenuBtn = page.getByRole('button', { name: /abrir el menú/i });
    this.loginLink = page.getByText('Iniciar sesión');
    this.emailInput = page.getByRole('textbox', { name: /correo electrónico/i });
    this.passInput = page.getByRole('textbox', { name: /contraseña/i });
    this.submitBtn = page.getByRole('button', { name: /^Iniciar sesión$/i });
  }

   async validateUI() {
      await expect(this.openMenuBtn, 'The button is not visible').toBeVisible( { timeout: 5000});
      await expect(this.openMenuBtn, 'The button is not enabled').toBeEnabled( { timeout: 5000});
   }

  async login(email, password) {
    await this.page.goto('/');
    await this.openMenuBtn.click();
    await this.loginLink.click();
    await this.emailInput.fill(email);
    await this.passInput.fill(password);
    await this.submitBtn.click();
  }
}