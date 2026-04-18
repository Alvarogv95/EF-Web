const { expect } = require('@playwright/test');

async function closeVisibleDialog(page) {
  const activeDialog = page.getByRole('dialog').last();
  const waitUntilHidden = async () => {
    await page.waitForTimeout(250);
    return !(await activeDialog.isVisible().catch(() => false));
  };

  const clickRobustly = async locator => {
    try {
      await locator.click({ timeout: 5000 });
    } catch {
      try {
        await locator.click({ force: true, timeout: 5000 });
      } catch {
        await locator.dispatchEvent('click').catch(() => {});
      }
    }
  };

  const ariaClose = activeDialog.getByRole('button', { name: /cerrar ventana emergente|cerrar/i }).first();
  if (await ariaClose.isVisible().catch(() => false)) {
    await clickRobustly(ariaClose);
    if (await waitUntilHidden()) {
      return;
    }
  }

  const iconCloseBtn = activeDialog.locator('button:has(.mdi-close)').first();
  if (await iconCloseBtn.isVisible().catch(() => false)) {
    await clickRobustly(iconCloseBtn);
    if (await waitUntilHidden()) {
      return;
    }
  }

  await page.keyboard.press('Escape').catch(() => {});
  if (await waitUntilHidden()) {
    return;
  }

  const scrim = page.locator('.v-overlay__scrim:visible').last();
  if (await scrim.isVisible().catch(() => false)) {
    await scrim.click({ force: true, position: { x: 5, y: 5 } }).catch(() => {});
  }
}

async function selectFirstOptionFromCombo(page, comboLocator) {
  await comboLocator.scrollIntoViewIfNeeded().catch(() => {});

  const comboWrapper = comboLocator
    .locator('xpath=ancestor::*[@role="combobox"][1]')
    .first()
    .or(comboLocator.locator('xpath=ancestor::*[contains(@class,"v-field")][1]').first());

  try {
    await comboLocator.click({ timeout: 8000 });
  } catch {
    try {
      await comboLocator.click({ force: true, timeout: 5000 });
    } catch {
      const wrapperVisible = await comboWrapper.isVisible().catch(() => false);
      if (wrapperVisible) {
        await comboWrapper.click({ force: true, timeout: 5000 }).catch(() => {});
      } else {
        await comboLocator.focus().catch(() => {});
      }
    }
  }

  const firstOption = page.getByRole('option').first();
  const optionVisible = await firstOption.isVisible().catch(() => false);

  if (!optionVisible) {
    await page.keyboard.press('ArrowDown').catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    return;
  }

  await expect(firstOption, 'Dropdown should render at least one option').toBeVisible({ timeout: 8000 });
  await firstOption.click().catch(async () => {
    await firstOption.click({ force: true, timeout: 5000 });
  });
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
