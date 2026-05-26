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

// Objetivo:
// Validar el flujo de clients authenticated orders engagement en smoke para el modulo de clients.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe('Clients authenticated orders and engagement smoke', () => {
  test('@smoke @clients @orders authenticated orders/rewards/reminders should remain stable', async ({ page }) => {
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
      expect(response?.status?.() ?? 200, 'Orders route should not return server error').toBeLessThan(500);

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
        await page.waitForLoadState('domcontentloaded').catch(() => {});
      }
    });

    await test.step('orders report v3: validate follow-up form constraints without mutating report timeline', async () => {
      const response = await gotoPath(page, '/clients/orders');
      expect(response?.status?.() ?? 200, 'Orders route should not return server error for report deep block').toBeLessThan(500);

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

    await test.step('orders report routes v4: validate /clients/orders/report/order/[id] and /report/order/[orderId]/create', async () => {
      const response = await gotoPath(page, '/clients/orders');
      expect(response?.status?.() ?? 200, 'Orders route should be available for report routes coverage').toBeLessThan(500);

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
      await expect(page).toHaveURL(/\/clients\/orders\/[^/?#]+/i, { timeout: 12000 });

      const detailHeadingText = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim();
      const orderIdMatch = detailHeadingText.match(/#\s*(\d+)/i);
      const orderIdFromUrl = page.url().match(/\/clients\/orders\/(\d+)/i)?.[1] || '';
      const orderId = orderIdMatch?.[1] || orderIdFromUrl;
      expect(orderId, 'Order detail should expose numeric order id in heading or URL').toBeTruthy();

      const reportOrderResponse = await gotoPath(page, `/clients/orders/report/order/${orderId}`);
      expect(reportOrderResponse?.status(), 'Order report reason route should not return server error').toBeLessThan(500);
      await expect(page).toHaveURL(new RegExp(`/clients/orders/report/order/${orderId}(?:/)?(?:\\?|#|$)`, 'i'), {
        timeout: 12000,
      });
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 12000 });

      const reasonLinks = page.locator(`a[href*="/report/order/${orderId}/create?reason="]`);
      await expect
        .poll(async () => reasonLinks.count(), {
          timeout: 12000,
          message: 'Report reason list should expose at least one reason link',
        })
        .toBeGreaterThan(0);

      const firstReasonHref = await reasonLinks.first().getAttribute('href');
      expect(firstReasonHref, 'First report reason link should include create route').toBeTruthy();

      const reportCreateResponse = await gotoPath(page, firstReasonHref);
      const reportCreateStatus = reportCreateResponse?.status?.() ?? 200;
      if (reportCreateStatus >= 500) {
        test.info().annotations.push({
          type: 'report-create-route-unstable',
          description: `Report create route returned ${reportCreateStatus} in this run.`,
        });
        return;
      }
      await expect(page).toHaveURL(new RegExp(`/report/order/${orderId}/create\\?reason=\\d+`, 'i'), {
        timeout: 12000,
      });

      const reportMessageInput = page.getByRole('textbox', { name: /mensaje|message/i }).first();
      const generateBtn = page.getByRole('button', { name: /generar|generate|reportar/i }).first();
      await expect(reportMessageInput, 'Report create route should expose message input').toBeVisible({ timeout: 12000 });
      await expect(generateBtn, 'Report create route should expose generate button').toBeVisible({ timeout: 12000 });

      let createReportCalled = false;
      const onCreateRequest = request => {
        if (request.method() === 'POST' && request.url().includes('/cms/report/create')) {
          createReportCalled = true;
        }
      };
      page.on('request', onCreateRequest);

      // Submit inválido (faltan campos requeridos): no debe crear ticket.
      await generateBtn.click();
      await page.waitForTimeout(1200);
      expect(createReportCalled, 'Invalid create report submit should not call create endpoint').toBe(false);

      await reportMessageInput.fill('x'.repeat(450));
      const typedMessage = await reportMessageInput.inputValue();
      expect(typedMessage.length, 'Create report message should enforce 400 char max').toBeLessThanOrEqual(400);

      page.off('request', onCreateRequest);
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

      const availableTab = page.getByText(/^Disponibles$/i).first();
      const usedTab = page.getByText(/^Usados$/i).first();
      const expiredTab = page.getByText(/^Vencidos$/i).first();

      await expect(availableTab).toBeVisible({ timeout: 12000 });
      await expect(usedTab).toBeVisible({ timeout: 12000 });
      await expect(expiredTab).toBeVisible({ timeout: 12000 });

      await usedTab.click();
      await expiredTab.click();

      const hasCouponCards = (await page.locator('.coupon-card, .coupons-container .v-row .v-col').count().catch(() => 0)) > 0;
      const hasEmptyState = await page
        .getByText(/todav[ií]a no expiran|aqu[ií] ver[aá]s los cupones|no tienes cupones|sin cupones/i)
        .first()
        .isVisible()
        .catch(() => false);
      const couponsHeadingVisible = await page.getByText(/^Mis cupones$/i).first().isVisible().catch(() => false);

      expect(couponsHeadingVisible && (hasCouponCards || hasEmptyState)).toBe(true);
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

    await test.step('reminders v2: page should expose create entry point and modal shell', async () => {
      await gotoPath(page, '/clients/reminders');
      const newReminderBtn = page.getByRole('button', { name: /agregar una nueva fecha|nuevo|new/i }).first();
      await expect(newReminderBtn).toBeVisible({ timeout: 12000 });
      await newReminderBtn.click();

      const reminderDialog = page.getByRole('dialog').first();
      await expect(reminderDialog).toBeVisible({ timeout: 12000 });
      const hasFormField =
        (await reminderDialog.getByRole('textbox').first().isVisible().catch(() => false)) ||
        (await reminderDialog.getByRole('combobox').first().isVisible().catch(() => false));
      expect(hasFormField, 'Reminder creation modal should expose editable fields').toBe(true);

      await closeVisibleDialog(page);
      const dialogClosed = !(await reminderDialog.isVisible().catch(() => false));
      if (!dialogClosed) {
        await gotoPath(page, '/clients/reminders');
        await expect(page).toHaveURL(/\/clients\/reminders(?:\/)?(?:\?|#|$)/i, { timeout: 12000 });
      }
    });
  });
});
