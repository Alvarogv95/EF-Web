const { expect } = require('@playwright/test');
const { LoginPage } = require('../../pages/login.page');

async function authenticateClientSession(page, { userMenuTestId, timeout = 15000 }) {
  const loginPage = new LoginPage(page);
  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
  await expect(page.getByTestId(userMenuTestId)).toContainText(/hola/i, { timeout });
}

module.exports = {
  authenticateClientSession,
};
