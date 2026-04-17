const { test, expect } = require('@playwright/test');
const t = require('../../../helpers/storefront.testids');
const { authenticateClientSession } = require('../../helpers/clients-auth.helper');
const {
  closeVisibleDialog,
  selectFirstOptionFromCombo,
  gotoPath,
  waitForApiResponse,
  assertEmptyStateByRegex,
  hasHardErrorScreen,
} = require('../../helpers/clients-deep-functional.helper');
const {
  openFirstOrderDetailFromOrders,
  openOrderReportFromDetailIfAvailable,
} = require('../../helpers/clients-page.actions');

test.describe('Clients authenticated orders and engagement smoke', () => {
  test('@smoke authenticated orders/rewards/reminders should remain stable', async ({ page }) => {
    test.setTimeout(180000);

    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run authenticated clients orders/engagement smoke.'
    );

    await test.step('authenticate user session', async () => {
      await authenticateClientSession(page, {
        userMenuTestId: t.auth.userMenuActivator,
        timeout: 15000,
      });
    });

    await test.step('orders v2: validate list, detail health, and conditional retry/report CTAs', async () => {
      const response = await gotoPath(page, '/clients/orders');
      expect(response?.status(), 'Orders route should not return server error').toBeLessThan(500);

      const hasHardError = await hasHardErrorScreen(page);
      expect(hasHardError, 'Orders route should not render hard 404/502 error page').toBe(false);

      const orderCards = page.locator('article.d-flex.flex-row.bg-white');
      const hasOrders = (await orderCards.count().catch(() => 0)) > 0;
      if (!hasOrders) {
        await assertEmptyStateByRegex(
          page,
          /no\s+tienes\s+pedidos|a[uú]n\s+no\s+tienes\s+pedidos|sin\s+pedidos/i,
          'Orders page should show empty state when there are no orders'
        );
        return;
      }

      await openFirstOrderDetailFromOrders(page);
      await expect(page).toHaveURL(/\/clients\/orders\/[^/?#]+/i, { timeout: 12000 });
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 12000 });

      const reportOpened = await openOrderReportFromDetailIfAvailable(page);
      if (reportOpened) {
        await expect(page).toHaveURL(/\/clients\/orders\/report\/[^/?#]+/i, { timeout: 12000 });
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 12000 });
        await expect(page.locator('text=/tel[eé]fono|correo|contacto|followup|seguimiento/i').first()).toBeVisible({
          timeout: 12000,
        });
        await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForLoadState('networkidle').catch(() => {});
      }
    });

    await test.step('orders report v3: validate follow-up form constraints without mutating report timeline', async () => {
      const response = await gotoPath(page, '/clients/orders');
      expect(response?.status(), 'Orders route should not return server error for report deep block').toBeLessThan(500);

      const orderCards = page.locator('article.d-flex.flex-row.bg-white');
      const hasOrders = (await orderCards.count().catch(() => 0)) > 0;
      if (!hasOrders) {
        await assertEmptyStateByRegex(
          page,
          /no\s+tienes\s+pedidos|a[uú]n\s+no\s+tienes\s+pedidos|sin\s+pedidos/i,
          'Orders should show empty state when account has no orders'
        );
        return;
      }

      await openFirstOrderDetailFromOrders(page);
      const reportOpened = await openOrderReportFromDetailIfAvailable(page);
      if (!reportOpened) {
        await expect(page).toHaveURL(/\/clients\/orders\/[^/?#]+/i, { timeout: 12000 });
        return;
      }

      const reportDetailsResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/cms/report/',
        method: 'GET',
        timeout: 20000,
      });
      const reportChatResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/cms/report/chat/',
        method: 'GET',
        timeout: 20000,
      });

      await expect(page).toHaveURL(/\/clients\/orders\/report\/[^/?#]+/i, { timeout: 12000 });
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 12000 });

      const reportDetailsResponse = await reportDetailsResponsePromise;
      const reportChatResponse = await reportChatResponsePromise;
      expect(reportDetailsResponse.status()).toBeLessThan(500);
      expect(reportChatResponse.status()).toBeLessThan(500);

      const messageInput = page.getByRole('textbox', { name: /mensaje|message/i }).first();
      const sendBtn = page.getByRole('button', { name: /enviar|send/i }).first();
      await expect(messageInput).toBeVisible({ timeout: 12000 });
      await expect(sendBtn).toBeVisible({ timeout: 12000 });

      const canSend = await sendBtn.isEnabled().catch(() => false);
      if (!canSend) {
        await expect(sendBtn).toBeDisabled();
        return;
      }

      let updateReportCalled = false;
      const onRequest = request => {
        if (request.method() === 'POST' && request.url().includes('/cms/update/report')) {
          updateReportCalled = true;
        }
      };
      page.on('request', onRequest);

      await sendBtn.click();
      await page.waitForTimeout(1200);
      expect(updateReportCalled, 'Empty follow-up submit should not call update report endpoint').toBe(false);

      await messageInput.fill('x'.repeat(450));
      const currentValue = await messageInput.inputValue();
      expect(currentValue.length).toBeLessThanOrEqual(400);
      page.off('request', onRequest);
    });

    await test.step('coupons v2: switch tabs and validate rewards-backed data load', async () => {
      const rewardsDataResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/customer/rewards',
        method: 'GET',
        timeout: 20000,
      });

      await gotoPath(page, '/clients/coupons');
      const rewardsDataResponse = await rewardsDataResponsePromise;
      expect(rewardsDataResponse.status()).toBeLessThan(500);

      const tabCards = page.locator('.v-item-group .v-card');
      await expect.poll(async () => tabCards.count(), { timeout: 12000 }).toBeGreaterThanOrEqual(3);
      await tabCards.nth(1).click();
      await tabCards.nth(2).click();

      const hasCouponCards = (await page.locator('.coupons-container .v-row .v-col').count().catch(() => 0)) > 0;
      const hasEmptyState = await page.locator('.coupons-container .empty-list-container').first().isVisible().catch(() => false);
      expect(hasCouponCards || hasEmptyState).toBe(true);
    });

    await test.step('rewards v2: validate rewards page and points-history API call', async () => {
      await gotoPath(page, '/clients/rewards');
      const historyBtn = page.getByRole('button', { name: /historial|history/i }).first();
      await expect(historyBtn).toBeVisible({ timeout: 12000 });

      const pointsHistoryResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/customer/points',
        method: 'GET',
        timeout: 20000,
      });
      await historyBtn.click();

      const historyDialog = page.getByRole('dialog').first();
      await expect(historyDialog).toBeVisible({ timeout: 12000 });

      const pointsHistoryResponse = await pointsHistoryResponsePromise;
      expect(pointsHistoryResponse.status()).toBeLessThan(500);
      await closeVisibleDialog(page);
      await expect(historyDialog).toBeHidden({ timeout: 12000 });
    });

    await test.step('reminders v2: create, edit and delete a reminder (cleanup)', async () => {
      await gotoPath(page, '/clients/reminders');
      const newReminderBtn = page.getByRole('button', { name: /nuevo|new/i }).first();
      await newReminderBtn.click();

      const reminderDialog = page.getByRole('dialog').first();
      await expect(reminderDialog).toBeVisible({ timeout: 12000 });

      const createdTitle = `QA Deep Reminder ${Date.now()}`;
      const updatedTitle = `${createdTitle} Edited`;

      await reminderDialog.getByRole('textbox').first().fill(createdTitle);
      const comboBoxes = reminderDialog.getByRole('combobox');
      await selectFirstOptionFromCombo(page, comboBoxes.nth(0));
      await selectFirstOptionFromCombo(page, comboBoxes.nth(1));
      await selectFirstOptionFromCombo(page, comboBoxes.nth(2));
      await selectFirstOptionFromCombo(page, comboBoxes.nth(3));

      const createResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/reminder',
        method: 'POST',
        timeout: 20000,
      });
      await reminderDialog.getByRole('button', { name: /guardar|save/i }).first().click();
      const createResponse = await createResponsePromise;
      expect(createResponse.status()).toBeLessThan(500);

      const createdCard = page.locator('.v-card').filter({ hasText: createdTitle }).first();
      await expect(createdCard).toBeVisible({ timeout: 20000 });
      await createdCard.locator('button:has(.mdi-pencil-outline)').first().click();

      const editDialog = page.getByRole('dialog').first();
      await editDialog.getByRole('textbox').first().fill(updatedTitle);

      const updateResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/reminder',
        method: 'PUT',
        timeout: 20000,
      });
      await editDialog.getByRole('button', { name: /guardar|save/i }).first().click();
      const updateResponse = await updateResponsePromise;
      expect(updateResponse.status()).toBeLessThan(500);

      const updatedCard = page.locator('.v-card').filter({ hasText: updatedTitle }).first();
      await expect(updatedCard).toBeVisible({ timeout: 20000 });
      await updatedCard.locator('button:has(.mdi-trash-can-outline)').first().click();

      const deleteConfirmDialog = page.getByRole('dialog').last();
      const deleteResponsePromise = waitForApiResponse(page, {
        urlIncludes: '/reminder',
        method: 'DELETE',
        timeout: 20000,
      });
      await deleteConfirmDialog.getByRole('button', { name: /eliminar|delete/i }).first().click();
      const deleteResponse = await deleteResponsePromise;
      expect(deleteResponse.status()).toBeLessThan(500);
    });
  });
});
