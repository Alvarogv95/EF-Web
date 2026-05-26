const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar persistencia de carrito para usuario autenticado.
// Validaciones clave:
// 1) El producto agregado persiste despues de recargar /shoppingcart.
// 2) Nombre y subtotal se mantienen consistentes tras reload.
// 3) El producto sigue presente despues de logout + login.
test('@smoke @auth @login @cart should keep cart product after reload and re-login', async ({ page, browserName }) => {
  test.setTimeout(120000);
  test.skip(browserName === 'firefox', 'Cart session persistence smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');

  test.skip(
    !process.env.EF_USER || !process.env.EF_PASS,
    'Set EF_USER and EF_PASS to enable the authenticated cart persistence smoke.'
  );

  const loginPage = new LoginPage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);

  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
  await mainCart.clearCartIfPresent(10, { strict: true });

  await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
  await addFirstProductToCart(page);
  await secondaryCart.waitForSecondaryCart();
  await secondaryCart.goToCart();

  await mainCart.validateBasicCartInfo();
  const initialProductName = await mainCart.getCartProductName();
  // El total puede incorporar envio de forma asincrona; el subtotal del producto debe persistir estable.
  const initialSubtotal = Number(await mainCart.getCartSubtotal());

  await page.reload({ waitUntil: 'domcontentloaded' });
  await mainCart.validateBasicCartInfo();

  const productNameAfterReload = await mainCart.getCartProductName();
  const subtotalAfterReload = Number(await mainCart.getCartSubtotal());

  expect(productNameAfterReload, 'The cart product changed after reloading shopping cart').toContain(initialProductName);
  expect(subtotalAfterReload, 'The cart subtotal changed after reloading shopping cart').toBe(initialSubtotal);

  await loginPage.logout();
  await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
  await mainCart.validateBasicCartInfo();

  const productNameAfterRelogin = await mainCart.getCartProductName();
  expect(productNameAfterRelogin, 'The cart product should persist after logging out and in again').toContain(initialProductName);

  await mainCart.clearCartIfPresent().catch(() => {});
});
