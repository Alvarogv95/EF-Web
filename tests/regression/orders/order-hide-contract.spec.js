const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');

async function revealHideOrderButton(page) {
  const hideOrderButton = page.getByRole('button', { name: /^Ocultar pedido$/i }).first();

  for (let attempt = 0; attempt < 8; attempt++) {
    if (await hideOrderButton.isVisible().catch(() => false)) {
      await hideOrderButton.scrollIntoViewIfNeeded().catch(() => {});
      return hideOrderButton;
    }

    // El boton esta al final del detalle; desplazamos la vista hasta encontrarlo.
    await page.mouse.wheel(0, 800).catch(() => {});
    await page.waitForTimeout(300);
  }

  return null;
}

async function confirmHideOrder(page) {
  const dialog = page
    .getByRole('dialog')
    .filter({ hasText: /ocultar pedido|ocultar/i })
    .last();

  await expect(dialog, 'El modal de confirmacion para ocultar pedido debe aparecer').toBeVisible({
    timeout: 10000,
  });

  const confirmButton = dialog
    .getByRole('button', { name: /^Ocultar$|Ocultar pedido|Confirmar|Aceptar/i })
    .last();

  await expect(confirmButton, 'El modal debe exponer la accion "Ocultar"').toBeVisible({
    timeout: 10000,
  });
  await expect(confirmButton, 'La accion "Ocultar" debe estar habilitada').toBeEnabled({
    timeout: 10000,
  });

  await confirmButton.click({ timeout: 5000 }).catch(async () => {
    await confirmButton.click({ force: true, timeout: 5000 });
  });

  await expect(dialog, 'El modal debe cerrarse despues de confirmar ocultar pedido').toBeHidden({
    timeout: 15000,
  }).catch(() => {});
}

async function waitForOrderRemovedFromList(page, ordersPage, orderNumber) {
  await page.goto('/clients/orders', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

  await expect
    .poll(async () => {
      const visibleOrder = await ordersPage.findOrderCard({ orderNumber });
      return Boolean(visibleOrder);
    }, {
      message: `El pedido ${orderNumber} ya no debe aparecer en Mis pedidos despues de ocultarlo`,
      timeout: 20000,
    })
    .toBe(false);
}

// Objetivo:
// Validar el flujo de ocultar pedido desde "Mis pedidos":
// 1) Entrar autenticado a la lista de pedidos.
// 2) Abrir el detalle con "Ver pedido".
// 3) Scrollear hasta "Ocultar pedido", confirmar el modal con "Ocultar".
// 4) Confirmar que el pedido ya no se liste en "Mis pedidos".
test('@regression @orders @hide order detail should hide an order from mis pedidos after confirmation', async ({ page }) => {
  test.setTimeout(120000);

  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to run order hide regression.'
  );

  const loginPage = new LoginPage(page);
  const ordersPage = new OrdersPage(page);
  let orderNumber = '';
  let hideOrderButton;

  await test.step('autenticar usuario y abrir Mis pedidos', async () => {
    // El flujo requiere sesion activa porque /clients/orders esta protegido.
    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await loginPage.dismissBlockingOverlays();
    await ordersPage.navigateToOrders(loginPage);
    await loginPage.dismissBlockingOverlays();
    await expect(page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
  });

  await test.step('buscar un pedido que permita ocultarse y abrir detalle', async () => {
    // Recorremos pedidos visibles porque no todos los estados exponen la accion "Ocultar pedido".
    const hasOrders = await ordersPage.orderCards.first()
      .waitFor({ state: 'visible', timeout: 12000 })
      .then(() => true)
      .catch(() => false);

    test.skip(!hasOrders, 'No hay pedidos visibles en Mis pedidos para validar ocultar pedido.');

    const visibleOrdersCount = await ordersPage.orderCards.count();

    for (let index = 0; index < visibleOrdersCount; index++) {
      // El modal de notificaciones puede aparecer de forma intermitente y tapar "Ver pedido".
      await loginPage.dismissBlockingOverlays();

      const candidateCard = ordersPage.orderCards.nth(index);
      const candidateOrderNumber = await ordersPage.getOrderNumber(candidateCard);

      if (!candidateOrderNumber) {
        continue;
      }

      const detailOpened = await ordersPage.openOrderDetail(candidateCard, { orderNumber: candidateOrderNumber });
      if (!detailOpened) {
        continue;
      }

      await loginPage.dismissBlockingOverlays();
      hideOrderButton = await revealHideOrderButton(page);
      if (hideOrderButton) {
        orderNumber = candidateOrderNumber;
        break;
      }

      await ordersPage.closeOrderDetailIfOpen();
      await expect(page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
      await ordersPage.orderCards.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    }

    test.skip(!hideOrderButton, 'No se encontro un pedido visible que exponga boton "Ocultar pedido".');
    expect(orderNumber, 'El pedido seleccionado debe exponer numero de pedido').toBeTruthy();
  });

  await test.step('confirmar modal para ocultar pedido', async () => {
    // El detalle ya quedo abierto en el pedido que expone "Ocultar pedido".
    await loginPage.dismissBlockingOverlays();

    const hideResponsePromise = page.waitForResponse((response) => {
      const method = response.request().method();
      return ['DELETE', 'PATCH', 'POST', 'PUT'].includes(method)
        && /order|pedido|customer/i.test(response.url());
    }, { timeout: 15000 }).catch(() => null);

    await hideOrderButton.click({ timeout: 5000 }).catch(async () => {
      await hideOrderButton.click({ force: true, timeout: 5000 });
    });

    await confirmHideOrder(page);

    const hideResponse = await hideResponsePromise;
    if (hideResponse) {
      expect(hideResponse.status(), 'La peticion para ocultar pedido no debe responder error').toBeLessThan(500);
    }
  });

  await test.step('validar que el pedido ya no aparece en Mis pedidos', async () => {
    // Regresamos a la lista y verificamos que el numero del pedido oculto ya no sea visible.
    await waitForOrderRemovedFromList(page, ordersPage, orderNumber);
  });
});
