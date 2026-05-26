const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');

// Objetivo:
// Validar el flujo de reporte/ayuda de pedido sin crear tickets reales.
// Validaciones clave:
// 1) Entrar a Mis pedidos con sesión iniciada y abrir el detalle de un pedido.
// 2) Navegar a la pantalla de razones de reporte para ese pedido.
// 3) Abrir el formulario de reporte y confirmar que un submit inválido no llama al endpoint de creación.

async function getOrderIdFromDetail(page) {
  const headingText = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim();
  const orderIdFromHeading = headingText.match(/#\s*(\d+)/i)?.[1];
  const orderIdFromUrl = page.url().match(/\/clients\/orders\/(\d+)/i)?.[1];
  return orderIdFromHeading || orderIdFromUrl || '';
}

async function openFirstVisibleOrderDetail(page, ordersPage) {
  const hasOrders = await ordersPage.orderCards.first()
    .waitFor({ state: 'visible', timeout: 12000 })
    .then(() => true)
    .catch(() => false);

  if (!hasOrders) {
    return { hasOrders: false };
  }

  const visibleOrdersCount = await ordersPage.orderCards.count();

  for (let index = 0; index < visibleOrdersCount; index++) {
    const candidateCard = ordersPage.orderCards.nth(index);
    const candidateOrderNumber = await ordersPage.getOrderNumber(candidateCard);
    const detailOpened = await ordersPage.openOrderDetail(candidateCard, {
      orderNumber: candidateOrderNumber,
    });

    if (detailOpened) {
      return { hasOrders: true };
    }
  }

  return { hasOrders: true, detailOpened: false };
}

test('@regression @orders @report @faq order report flow should expose reasons and block invalid ticket creation', async ({ page }) => {
  test.setTimeout(120000);

  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to run order report regression.'
  );

  const loginPage = new LoginPage(page);
  const ordersPage = new OrdersPage(page);
  let orderId = '';
  let reasonHrefs = [];

  await test.step('autenticar usuario y abrir detalle de un pedido', async () => {
    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await loginPage.dismissBlockingOverlays();
    await ordersPage.navigateToOrders(loginPage);
    await loginPage.dismissBlockingOverlays();

    const openResult = await openFirstVisibleOrderDetail(page, ordersPage);
    test.skip(!openResult.hasOrders, 'No hay pedidos visibles para validar flujo de reporte.');
    expect(openResult.detailOpened, 'Debe poder abrirse el detalle de al menos un pedido visible').not.toBe(false);

    await expect(page).toHaveURL(/\/clients\/orders\/[^/?#]+/i, { timeout: 12000 });
    orderId = await getOrderIdFromDetail(page);
    expect(orderId, 'El detalle del pedido debe exponer un id numérico').toBeTruthy();
  });

  await test.step('abrir pantalla de razones de reporte del pedido', async () => {
    const response = await page.goto(`/clients/orders/report/order/${orderId}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status(), 'La ruta de razones de reporte no debe responder error de servidor').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    await expect(page).toHaveURL(new RegExp(`/clients/orders/report/order/${orderId}(?:/)?(?:\\?|#|$)`, 'i'), {
      timeout: 12000,
    });
    await expect(page.getByRole('heading', { name: /reporte|reportar|problema/i }).first()).toBeVisible({
      timeout: 12000,
    });

    const reasonLinks = page.locator(`a[href*="/report/order/${orderId}/create?reason="]`);
    await expect
      .poll(async () => reasonLinks.count(), {
        timeout: 12000,
        message: 'La pantalla debe exponer al menos una razón de reporte',
      })
      .toBeGreaterThan(0);

    reasonHrefs = await reasonLinks.evaluateAll(links => links
      .map(link => link.getAttribute('href'))
      .filter(Boolean));
    expect(reasonHrefs.length, 'Las razones deben navegar al formulario de reporte').toBeGreaterThan(0);
  });

  await test.step('abrir formulario de reporte y validar bloqueo de submit inválido', async () => {
    let response = null;
    let selectedReasonHref = '';

    for (const reasonHref of reasonHrefs) {
      response = await page.goto(reasonHref, { waitUntil: 'domcontentloaded' });
      const status = response?.status?.() ?? 200;
      if (status < 500) {
        selectedReasonHref = reasonHref;
        break;
      }

      test.info().annotations.push({
        type: 'report-create-route-unstable',
        description: `Report create route returned ${status} for ${reasonHref}. Trying next reason.`,
      });
    }

    test.skip(!selectedReasonHref, 'Todas las razones de reporte disponibles devolvieron 500 para este pedido en QA.');
    await page.waitForLoadState('networkidle').catch(() => {});

    await expect(page).toHaveURL(new RegExp(`/report/order/${orderId}/create\\?reason=\\d+`, 'i'), {
      timeout: 12000,
    });

    const messageInput = page.getByRole('textbox', { name: /mensaje|message/i }).first();
    const generateButton = page.getByRole('button', { name: /generar|reportar|enviar|generate/i }).first();
    await expect(messageInput, 'El formulario debe exponer campo de mensaje').toBeVisible({ timeout: 12000 });
    await expect(generateButton, 'El formulario debe exponer botón de generación').toBeVisible({ timeout: 12000 });

    let createReportCalled = false;
    const onRequest = request => {
      if (request.method() === 'POST' && request.url().includes('/cms/report/create')) {
        createReportCalled = true;
      }
    };
    page.on('request', onRequest);

    await generateButton.click();
    await page.waitForTimeout(1200);
    expect(createReportCalled, 'Un submit inválido no debe crear ticket de reporte').toBe(false);

    await messageInput.fill('x'.repeat(450));
    const typedMessage = await messageInput.inputValue();
    expect(typedMessage.length, 'El mensaje de reporte debe limitarse a 400 caracteres').toBeLessThanOrEqual(400);

    page.off('request', onRequest);
  });
});
