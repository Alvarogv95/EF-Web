const { test, expect } = require('@playwright/test');
const t = require('../../../helpers/storefront.testids');
const { authenticateClientSession } = require('../../helpers/clients-auth.helper');
const {
  closeVisibleDialog,
  gotoPath,
  waitForApiResponse,
  assertOnPathAndAuthenticatedShell,
  assertEmptyStateByRegex,
} = require('../../helpers/clients-deep-functional.helper');
const { openMyInfoEditModalByIndex } = require('../../helpers/clients-page.actions');

// Objetivo:
// Validar el flujo de clients authenticated profile en smoke para el modulo de clients.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe('Clients authenticated profile smoke', () => {
  test('@smoke @clients @profile authenticated profile/account sections should remain stable', async ({ page }) => {
    test.setTimeout(180000);

    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run authenticated clients profile smoke.'
    );

    await test.step('authenticate user session', async () => {
      await authenticateClientSession(page, {
        userMenuTestId: t.auth.userMenuActivator,
        timeout: 15000,
      });
    });

    await test.step('auth session resilience v2: preserve authenticated shell across refresh and browser history', async () => {
      await gotoPath(page, '/clients/rewards');
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/rewards(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/rewards(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });

      await gotoPath(page, '/clients/orders');
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/orders(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });

      await gotoPath(page, '/clients/my-info');
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/my-info(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });

      await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/orders(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });

      await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      await assertOnPathAndAuthenticatedShell(page, {
        pathRegex: /\/clients\/my-info(?:\/)?(?:\?|#|$)/i,
        userMenuTestId: t.auth.userMenuActivator,
      });
    });

    await test.step('clients landing/navigation v2: hub redirect and aside links should route to core sections', async () => {
      const response = await gotoPath(page, '/clients');
      expect(response?.status(), 'Clients hub route should not return server error').toBeLessThan(500);

      const inClientsArea = /\/clients(?:\/|$)/i.test(page.url());
      expect(inClientsArea, 'Clients entry should keep user in /clients area').toBe(true);

      const asideNav = page.locator('aside nav').first();
      await expect(asideNav, 'Clients aside navigation should be visible').toBeVisible({ timeout: 12000 });

      const targets = [
        '/clients/my-info',
        '/clients/orders',
        '/clients/address',
        '/clients/reminders',
        '/clients/rewards',
        '/clients/coupons',
      ];

      for (const targetPath of targets) {
        const navLink = asideNav.locator(`a[href="${targetPath}"]`).first();
        await expect(navLink, `Aside should expose link to ${targetPath}`).toBeVisible({ timeout: 10000 });
        await navLink.click();
        await page.waitForLoadState('networkidle').catch(() => {});
        await expect(page, `Clicking aside link should navigate to ${targetPath}`).toHaveURL(
          new RegExp(`${targetPath}(?:/)?(?:\\?|#|$)`, 'i'),
          { timeout: 12000 }
        );
      }
    });

    await test.step('my-info: open first edit action and close modal safely', async () => {
      await gotoPath(page, '/clients/my-info');
      const dialog = await openMyInfoEditModalByIndex(page, 0, {
        minButtons: 1,
        message: 'My-info should render edit actions',
      });
      await closeVisibleDialog(page);
      await expect(dialog, 'Edit modal should close after dismiss action').toBeHidden({ timeout: 12000 });
    });

    await test.step('my-info: submit idempotent name update and validate profile PUT request', async () => {
      await gotoPath(page, '/clients/my-info');
      const dialog = await openMyInfoEditModalByIndex(page, 0, {
        minButtons: 1,
        message: 'My-info should render edit actions for deep functional validation',
      });

      const firstNameInput = dialog.locator('input').nth(0);
      const lastNameInput = dialog.locator('input').nth(1);
      await expect(firstNameInput).toBeVisible({ timeout: 10000 });
      await expect(lastNameInput).toBeVisible({ timeout: 10000 });

      const currentFirstName = (await firstNameInput.inputValue()).trim();
      const currentLastName = (await lastNameInput.inputValue()).trim();

      await firstNameInput.fill(currentFirstName);
      await lastNameInput.fill(currentLastName);

      const profileUpdateResponse = waitForApiResponse(page, {
        urlIncludes: '/customer/profile/data',
        method: 'PUT',
        timeout: 15000,
      });

      await dialog.getByRole('button', { name: /guardar|save/i }).first().click();
      const putResponse = await profileUpdateResponse;
      expect(putResponse.status(), 'Profile update should not fail with server error').toBeLessThan(500);

      const updatePayload = putResponse.request().postDataJSON();
      expect(updatePayload?.name).toBe(currentFirstName);
      expect(updatePayload?.last_name).toBe(currentLastName);
      await expect(dialog).toBeHidden({ timeout: 12000 });
    });

    await test.step('my-info v3: submit idempotent gender update and validate profile payload', async () => {
      await gotoPath(page, '/clients/my-info');
      const dialog = await openMyInfoEditModalByIndex(page, 1, { minButtons: 3 });

      const selectedGenderInput = dialog.locator('input[type="radio"]:checked').first();
      const selectedGenderValue = (await selectedGenderInput.getAttribute('value')) || '';

      const profileUpdateResponse = waitForApiResponse(page, {
        urlIncludes: '/customer/profile/data',
        method: 'PUT',
        timeout: 15000,
      });

      await dialog.getByRole('button', { name: /guardar|save/i }).first().click();
      const putResponse = await profileUpdateResponse;
      expect(putResponse.status()).toBeLessThan(500);
      expect(putResponse.request().postDataJSON()?.gender).toBe(selectedGenderValue);
      await expect(dialog).toBeHidden({ timeout: 12000 });
    });

    await test.step('my-info v3: submit idempotent phone update and validate profile payload', async () => {
      await gotoPath(page, '/clients/my-info');
      const dialog = await openMyInfoEditModalByIndex(page, 2, { minButtons: 3 });

      const phoneInputs = dialog.locator('input');
      const currentCode = ((await phoneInputs.nth(0).inputValue().catch(() => '')) || '').trim();
      const currentPhone = ((await phoneInputs.nth(1).inputValue().catch(() => '')) || '').trim();

      await phoneInputs.nth(0).fill(currentCode);
      await phoneInputs.nth(1).fill(currentPhone);

      const saveBtn = dialog.getByRole('button', { name: /guardar|save/i }).first();
      const profileUpdateResponse = waitForApiResponse(page, {
        urlIncludes: '/customer/profile/data',
        method: 'PUT',
        timeout: 15000,
      }).catch(() => null);

      await saveBtn.click();
      const putResponse = await profileUpdateResponse;

      if (!putResponse) {
        const dialogStillVisible = await dialog.isVisible().catch(() => false);
        const saveStillVisible = await saveBtn.isVisible().catch(() => false);
        expect(
          dialogStillVisible && saveStillVisible,
          'Phone modal should remain stable when unchanged data does not trigger an update request'
        ).toBe(true);
        await closeVisibleDialog(page);
        const dialogClosed = !(await dialog.isVisible().catch(() => false));
        if (!dialogClosed) {
          await gotoPath(page, '/clients/my-info');
          await expect(page).toHaveURL(/\/clients\/my-info(?:\/)?(?:\?|#|$)/i, { timeout: 12000 });
        }
        return;
      }

      expect(putResponse.status()).toBeLessThan(500);

      const updatePayload = putResponse.request().postDataJSON();
      expect(updatePayload?.lada).toBeTruthy();
      expect(updatePayload?.phone_number).toBeTruthy();
      await expect(dialog).toBeHidden({ timeout: 12000 });
    });

    await test.step('address: open "new address" modal and close without persisting', async () => {
      await gotoPath(page, '/clients/address');
      const createAddressBtn = page.getByRole('button', { name: /\+\s*/i }).first();
      await createAddressBtn.click();
      const dialog = page.getByRole('dialog').first();
      await expect(dialog).toBeVisible({ timeout: 12000 });
      await closeVisibleDialog(page);
      const dialogClosed = !(await dialog.isVisible().catch(() => false));
      if (!dialogClosed) {
        await gotoPath(page, '/clients/address');
        await expect(page).toHaveURL(/\/clients\/address(?:\/)?(?:\?|#|$)/i, { timeout: 12000 });
      }
    });

    await test.step('address v2: existing address entries should expose management actions and keep page stable', async () => {
      await gotoPath(page, '/clients/address');
      const addressEntries = page.getByText(/¿Misma direcci[oó]n, diferente destinatario\?/i);
      const hasAddresses = (await addressEntries.count().catch(() => 0)) > 0;

      if (!hasAddresses) {
        const createAddressBtn = page.getByRole('button', { name: /agregar una nueva direcci[oó]n/i }).first();
        await expect(createAddressBtn, 'Address page should expose create-address entry point when there are no saved addresses').toBeVisible({
          timeout: 12000,
        });
        return;
      }

      const firstAddressEntry = addressEntries.first().locator('xpath=ancestor::*[.//button][1]');
      const managementButtons = firstAddressEntry.locator('button');
      await expect
        .poll(async () => managementButtons.count(), {
          timeout: 12000,
          message: 'Address entries should expose at least one management action',
        })
        .toBeGreaterThan(0);

      await expect(page).toHaveURL(/\/clients\/address(?:\/)?(?:\?|#|$)/i, { timeout: 12000 });
    });
  });
});
