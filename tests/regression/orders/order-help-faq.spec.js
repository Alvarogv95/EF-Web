const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');

async function revealOrderHelpButton(page) {
  const helpButton = page
    .getByRole('link', { name: /^Ayuda con (mi|el) pedido$/i })
    .or(page.getByRole('button', { name: /^Ayuda con (mi|el) pedido$/i }))
    .first();

  for (let attempt = 0; attempt < 8; attempt++) {
    if (await helpButton.isVisible().catch(() => false)) {
      await helpButton.scrollIntoViewIfNeeded().catch(() => {});
      return helpButton;
    }

    // El boton se encuentra al final del detalle del pedido, junto a "Ocultar pedido".
    await page.mouse.wheel(0, 800).catch(() => {});
    await page.waitForTimeout(300);
  }

  return null;
}

async function clickHelpButtonAndResolveTargetPage(page, helpButton) {
  const popupPromise = page.waitForEvent('popup', { timeout: 3000 }).catch(() => null);

  await helpButton.click({ timeout: 5000 }).catch(async () => {
    await helpButton.click({ force: true, timeout: 5000 });
  });

  const popup = await popupPromise;
  const targetPage = popup || page;
  await targetPage.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
  await targetPage.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

  return targetPage;
}

// Objetivo:
// Validar que el boton "Ayuda con mi/el pedido" dentro del detalle de un pedido redirige correctamente a FAQ.
// Validaciones clave:
// 1) Entrar autenticado a "Mis pedidos".
// 2) Abrir el detalle de un pedido desde "Ver pedido".
// 3) Scrollear hasta "Ayuda con mi/el pedido" y dar click.
// 4) Confirmar que la navegacion llega a una ruta de FAQ.
test('@regression @orders @faq @site order detail help button should redirect to FAQ', async ({ page }) => {
  test.setTimeout(90000);

  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to run order help FAQ regression.'
  );

  const loginPage = new LoginPage(page);
  const ordersPage = new OrdersPage(page);
  let helpButton;

  await test.step('autenticar usuario y abrir Mis pedidos', async () => {
    // El detalle de pedidos requiere sesion activa porque /clients/orders esta protegido.
    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await loginPage.dismissBlockingOverlays();
    await ordersPage.navigateToOrders(loginPage);
    await loginPage.dismissBlockingOverlays();
    await expect(page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
  });

  await test.step('abrir un pedido que exponga Ayuda con mi pedido', async () => {
    // Recorremos pedidos visibles porque el boton puede depender del estado/configuracion del pedido.
    const hasOrders = await ordersPage.orderCards.first()
      .waitFor({ state: 'visible', timeout: 12000 })
      .then(() => true)
      .catch(() => false);

    test.skip(!hasOrders, 'No hay pedidos visibles en Mis pedidos para validar Ayuda con mi pedido.');

    const visibleOrdersCount = await ordersPage.orderCards.count();

    for (let index = 0; index < visibleOrdersCount; index++) {
      // Cerramos overlays intermitentes para evitar que bloqueen el click en "Ver pedido".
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
      helpButton = await revealOrderHelpButton(page);
      if (helpButton) {
        break;
      }

      await ordersPage.closeOrderDetailIfOpen();
      await expect(page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
      await ordersPage.orderCards.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    }

    test.skip(!helpButton, 'No se encontro un pedido visible que exponga boton "Ayuda con mi pedido".');
  });

  await test.step('validar redireccion a FAQ desde Ayuda con mi pedido', async () => {
    // La liga puede navegar en la misma pestana o abrir una nueva; validamos el destino final en ambos casos.
    const targetPage = await clickHelpButtonAndResolveTargetPage(page, helpButton);
    await expect(targetPage, 'Ayuda con mi pedido debe redirigir a FAQ').toHaveURL(/\/faq(?:\/\d+)?(?:[?#]|$)/i, {
      timeout: 15000,
    });
  });
});
