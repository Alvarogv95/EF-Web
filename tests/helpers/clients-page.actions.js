const { expect } = require('@playwright/test');

async function openMyInfoEditModalByIndex(page, index, { minButtons = 1, timeout = 12000, message } = {}) {
  const editButtons = page.locator('span.text-primary').filter({ hasText: /editar/i });
  await expect
    .poll(async () => editButtons.count(), {
      timeout,
      message: message || 'My-info should render edit actions',
    })
    .toBeGreaterThanOrEqual(minButtons);

  await editButtons.nth(index).click();
  const dialog = page.getByRole('dialog').first();
  await expect(dialog, 'Expected edit modal to open').toBeVisible({ timeout });
  return dialog;
}

async function openFirstOrderDetailFromOrders(page, { timeout = 10000 } = {}) {
  const orderCards = page.locator('article.d-flex.flex-row.bg-white');
  const hasOrders = (await orderCards.count().catch(() => 0)) > 0;

  if (!hasOrders) {
    return { hasOrders: false };
  }

  const firstOrder = orderCards.first();
  await expect(firstOrder, 'At least one order card should be visible').toBeVisible({ timeout });

  const orderDetailLink = firstOrder.locator('a[href*="/clients/orders/"]').first();
  await expect(orderDetailLink, 'An order card should expose detail navigation').toBeVisible({ timeout });
  await orderDetailLink.click();
  await page.waitForLoadState('networkidle').catch(() => {});

  return { hasOrders: true, firstOrder };
}

async function openOrderReportFromDetailIfAvailable(page) {
  const reportLink = page.locator('a[href*="/clients/orders/report/"]').first();
  const reportVisible = await reportLink.isVisible().catch(() => false);

  if (!reportVisible) {
    return false;
  }

  await reportLink.click();
  await page.waitForLoadState('networkidle').catch(() => {});
  return true;
}

module.exports = {
  openMyInfoEditModalByIndex,
  openFirstOrderDetailFromOrders,
  openOrderReportFromDetailIfAvailable,
};
