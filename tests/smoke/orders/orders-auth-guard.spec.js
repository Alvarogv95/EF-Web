const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { OrdersPage } = require('../../../pages/orders.page');

function getPathname(currentUrl) {
  try {
    return new URL(currentUrl).pathname;
  } catch {
    return currentUrl || '';
  }
}

function isProtectedOrdersPath(pathname) {
  return /^\/clients\/orders(?:\/.*)?$/i.test(String(pathname || ''));
}

async function assertGuestRouteBlocked(page, loginPage, route, protectedContentLocator) {
  await page.goto(route, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await loginPage.dismissBlockingOverlays().catch(() => {});

  const guardResolved = await expect
    .poll(
      async () => {
        const pathname = getPathname(page.url());
        const protectedContentVisible = await protectedContentLocator.isVisible().catch(() => false);
        const loginFormVisible = await page.getByRole('textbox', { name: /correo electr[oó]nico/i }).first().isVisible().catch(() => false);
        const loginTextVisible = await page.getByText(/^Iniciar sesi[oó]n$/i).first().isVisible().catch(() => false);
        const escapedProtectedRoute = !isProtectedOrdersPath(pathname);

        return !protectedContentVisible && (escapedProtectedRoute || loginFormVisible || loginTextVisible);
      },
      {
        timeout: 15000,
        message: `Guest access guard did not resolve for protected route "${route}"`,
      }
    )
    .toBeTruthy()
    .then(() => true)
    .catch(() => false);

  expect(guardResolved, `Guest session should be redirected or blocked when opening "${route}"`).toBeTruthy();

  const finalPathname = getPathname(page.url());
  const protectedContentVisible = await protectedContentLocator.isVisible().catch(() => false);
  const loginFormVisible = await page.getByRole('textbox', { name: /correo electr[oó]nico/i }).first().isVisible().catch(() => false);
  const loginTextVisible = await page.getByText(/^Iniciar sesi[oó]n$/i).first().isVisible().catch(() => false);

  expect(
    protectedContentVisible,
    `Protected orders content should never be visible to a guest on "${route}". finalPath="${finalPathname}"`
  ).toBeFalsy();

  if (isProtectedOrdersPath(finalPathname)) {
    expect(
      loginFormVisible || loginTextVisible,
      `If the protected route remains open, the app should show a login/blocking surface. finalPath="${finalPathname}"`
    ).toBeTruthy();
  } else {
    expect(finalPathname, `Guest route should redirect away from protected path "${route}"`).toBe('/');
  }

  await loginPage.expectGuestSession();
}

// Objetivo:
// Validar el guard de autenticacion de "Mis pedidos" y "Detalle del pedido".
// Validaciones clave:
// 1) Capturar un orderId real en sesion autenticada.
// 2) Cerrar sesion y confirmar estado invitado.
// 3) Como invitado, /clients/orders no debe exponer contenido protegido.
// 4) Como invitado, /clients/orders/:id no debe exponer detalle del pedido.
test('@smoke @orders guest should be blocked from mis pedidos and order detail routes', async ({ page }) => {
  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the orders auth guard smoke.'
  );

  const loginPage = new LoginPage(page);
  const ordersPage = new OrdersPage(page);
  let capturedOrderNumber = '';

  await test.step('login and capture one valid order id', async () => {
    await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
    await ordersPage.navigateToOrders(loginPage);
    await ordersPage.assertOrdersPageVisible();

    const orderCount = await ordersPage.orderCards.count().catch(() => 0);
    if (orderCount > 0) {
      capturedOrderNumber = String(await ordersPage.getOrderNumber(ordersPage.orderCards.first()).catch(() => ''))
        .replace(/\D/g, '')
        .trim();
    }

    if (!capturedOrderNumber) {
      capturedOrderNumber = 'auth-guard-sentinel';
      test.info().annotations.push({
        type: 'orders-id-fallback',
        description: 'No order card was available while authenticated, so the detail guard used a synthetic route id.',
      });
    }

    await loginPage.logout();
    await loginPage.expectGuestSession();
  });

  await test.step('guest session should be redirected or blocked on mis pedidos route', async () => {
    await assertGuestRouteBlocked(
      page,
      loginPage,
      '/clients/orders',
      ordersPage.orderCards.first()
    );
  });

  await test.step('guest session should be redirected or blocked on order detail route', async () => {
    await assertGuestRouteBlocked(
      page,
      loginPage,
      `/clients/orders/${capturedOrderNumber}`,
      page.getByRole('heading', { level: 1, name: /Pedido #/i }).first()
    );
  });
});
