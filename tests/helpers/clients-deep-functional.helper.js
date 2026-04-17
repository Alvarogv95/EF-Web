const { expect } = require('@playwright/test');

async function closeVisibleDialog(page) {
  const ariaClose = page.getByRole('button', { name: /cerrar ventana emergente/i }).first();
  if (await ariaClose.isVisible().catch(() => false)) {
    await ariaClose.click({ timeout: 5000 }).catch(async () => {
      await ariaClose.click({ force: true, timeout: 5000 });
    });
    return;
  }

  const iconCloseBtn = page.locator('.v-overlay--active button:has(.mdi-close)').first();
  if (await iconCloseBtn.isVisible().catch(() => false)) {
    await iconCloseBtn.click({ timeout: 5000 }).catch(async () => {
      await iconCloseBtn.click({ force: true, timeout: 5000 });
    });
    return;
  }

  await page.keyboard.press('Escape').catch(() => {});
}

async function selectFirstOptionFromCombo(page, comboLocator) {
  await comboLocator.click({ timeout: 8000 });
  const firstOption = page.getByRole('option').first();
  await expect(firstOption, 'Dropdown should render at least one option').toBeVisible({ timeout: 8000 });
  await firstOption.click();
}

async function gotoPath(page, path) {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  return response;
}

async function assertOnPathAndAuthenticatedShell(
  page,
  {
    pathRegex,
    userMenuTestId,
    timeout = 12000,
    urlMessage = 'Expected authenticated route to be loaded',
    shellMessage = 'Expected authenticated user shell to be visible',
  }
) {
  await expect(page, urlMessage).toHaveURL(pathRegex, { timeout });
  await expect(page.getByTestId(userMenuTestId), shellMessage).toBeVisible({ timeout });
}

async function assertEmptyStateByRegex(page, emptyStateRegex, message, timeout = 12000) {
  const emptyStateVisible = await page.getByText(emptyStateRegex).first().isVisible().catch(() => false);
  expect(emptyStateVisible, message).toBe(true);
}

async function hasHardErrorScreen(page) {
  const has404 = await page.getByText(/esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
  const has502 = await page.getByRole('heading', { name: /502 bad gateway/i }).isVisible().catch(() => false);
  return has404 || has502;
}

function waitForApiResponse(page, { urlIncludes, method = 'GET', timeout = 20000 }) {
  return page.waitForResponse(
    response => response.url().includes(urlIncludes) && response.request().method() === method,
    { timeout }
  );
}

module.exports = {
  closeVisibleDialog,
  selectFirstOptionFromCombo,
  gotoPath,
  assertOnPathAndAuthenticatedShell,
  assertEmptyStateByRegex,
  hasHardErrorScreen,
  waitForApiResponse,
};
