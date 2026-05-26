const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');

// Objetivo:
// Validar el contrato de reintento de pago desde "Mis pedidos" cuando existe un pedido elegible.
// Validaciones clave:
// 1) Buscar pedidos con estado "Pendiente de pago" o "Pago rechazado".
// 2) Abrir el detalle del pedido y localizar una acción de pago/reintento.
// 3) Confirmar que la acción lleva a una superficie de pago sin completar una compra.

function isRetryablePaymentStatus(statusText) {
  return /pendiente de pago|pago rechazado/i.test(String(statusText || ''));
}

async function findRetryableOrderCardAcrossPages(ordersPage) {
  const hasOrders = await ordersPage.orderCards.first()
    .waitFor({ state: 'visible', timeout: 12000 })
    .then(() => true)
    .catch(() => false);

  if (!hasOrders) {
    return null;
  }

  const lastPage = await ordersPage.getLastPage();
  for (let pageNumber = 1; pageNumber <= lastPage; pageNumber++) {
    if (pageNumber > 1) {
      const navigated = await ordersPage.goToPage(pageNumber);
      if (!navigated) break;
    }

    const count = await ordersPage.orderCards.count().catch(() => 0);
    for (let index = 0; index < count; index++) {
      const card = ordersPage.orderCards.nth(index);
      const statusText = await ordersPage.getOrderStatus(card);
      const cardText = await ordersPage.getOrderCardText(card);

      if (isRetryablePaymentStatus(statusText) || isRetryablePaymentStatus(cardText)) {
        return {
          card,
          orderNumber: await ordersPage.getOrderNumber(card),
          statusText: statusText || cardText,
        };
      }
    }
  }

  return null;
}

async function findPaymentRetryAction(page) {
  const retryAction = page
    .getByRole('link', { name: /pagar|reintentar|intentar de nuevo|completar pago|continuar.*pago|cambiar.*m[eé]todo/i })
    .or(page.getByRole('button', { name: /pagar|reintentar|intentar de nuevo|completar pago|continuar.*pago|cambiar.*m[eé]todo/i }))
    .first();

  for (let attempt = 0; attempt < 8; attempt++) {
    if (await retryAction.isVisible().catch(() => false)) {
      await retryAction.scrollIntoViewIfNeeded().catch(() => {});
      return retryAction;
    }

    // En detalle de pedido los CTAs pueden estar debajo del bloque de pago.
    await page.mouse.wheel(0, 700).catch(() => {});
    await page.waitForTimeout(250);
  }

  return null;
}

async function clickRetryActionAndResolveTarget(page, retryAction) {
  const popupPromise = page.waitForEvent('popup', { timeout: 3000 }).catch(() => null);

  await retryAction.click({ timeout: 5000 }).catch(async () => {
    await retryAction.click({ force: true, timeout: 5000 });
  });

  const popup = await popupPromise;
  const targetPage = popup || page;
  await targetPage.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
  await targetPage.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  return targetPage;
}

async function hasPaymentRetryDestination(targetPage) {
  const currentUrl = targetPage.url();
  const paymentUiVisible = await targetPage
    .getByText(/completa el pago|m[eé]todo de pago|tarjeta|paypal|oxxo|spei|mercado pago|monto a pagar|referencia/i)
    .first()
    .isVisible()
    .catch(() => false);
  const paymentLikeUrl = /checkout|payment|pago|paypal|mercadopago|webview|order/i.test(currentUrl);
  const hardErrorVisible = await targetPage.getByText(/502 bad gateway|esta p[aá]gina no existe/i).first().isVisible().catch(() => false);

  return {
    currentUrl,
    paymentUiVisible,
    paymentLikeUrl,
    hardErrorVisible,
  };
}

test('@regression @payments @orders order payment retry action should open a payment surface when available', async ({ page, browserName }) => {
  test.setTimeout(120000);
  test.skip(browserName !== 'chromium', 'El reintento de pago desde pedidos se estabiliza en chromium.');
  test.skip(!process.env.EF_USER || !process.env.EF_PASS, 'EF_USER y EF_PASS son requeridos para validar reintento de pago.');

  const loginPage = new LoginPage(page);
  const ordersPage = new OrdersPage(page);
  let retryableOrder = null;
  let retryAction = null;

  await test.step('autenticar usuario y abrir Mis pedidos', async () => {
    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await loginPage.dismissBlockingOverlays();
    await ordersPage.navigateToOrders(loginPage);
    await loginPage.dismissBlockingOverlays();
    await expect(page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
  });

  await test.step('buscar pedido pendiente/rechazado y abrir detalle', async () => {
    retryableOrder = await findRetryableOrderCardAcrossPages(ordersPage);
    test.skip(
      !retryableOrder,
      'No hay pedidos visibles con estado Pendiente de pago o Pago rechazado para validar reintento.'
    );

    const detailOpened = await ordersPage.openOrderDetail(retryableOrder.card, {
      orderNumber: retryableOrder.orderNumber,
    });
    expect(detailOpened, `Debe abrir detalle del pedido elegible ${retryableOrder.orderNumber}`).toBeTruthy();
  });

  await test.step('localizar accion de reintento/pago en el detalle', async () => {
    retryAction = await findPaymentRetryAction(page);
    expect(
      retryAction,
      `El pedido ${retryableOrder?.orderNumber || ''} con estado "${retryableOrder?.statusText || ''}" debe exponer accion de pago/reintento`
    ).toBeTruthy();
  });

  await test.step('ejecutar accion y validar destino de pago sin completar compra', async () => {
    const targetPage = await clickRetryActionAndResolveTarget(page, retryAction);
    const destination = await hasPaymentRetryDestination(targetPage);

    expect(destination.hardErrorVisible, `El reintento no debe caer en error. URL: ${destination.currentUrl}`).toBeFalsy();
    expect(
      destination.paymentLikeUrl || destination.paymentUiVisible,
      `La accion de reintento debe llevar a una superficie de pago. URL: ${destination.currentUrl}`
    ).toBeTruthy();
  });
});
