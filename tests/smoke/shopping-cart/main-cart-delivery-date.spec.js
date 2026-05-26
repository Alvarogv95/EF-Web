const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

// Objetivo:
// Validar que desde el carrito principal se pueda editar fecha de entrega
// sin perder consistencia del resumen del pedido.
// Validaciones clave:
// 1) El control de fecha existe y responde.
// 2) Si se selecciona fecha, deja de estar en placeholder.
// 3) El resumen y total siguen visibles y con monto mayor a cero.
test('@smoke @cart @location @calendar @shipping should allow updating delivery date from main cart and keep totals available', async ({ page, browserName }) => {
  test.setTimeout(180000);
  test.skip(browserName === 'firefox', 'Main cart delivery-date smoke is currently unstable on firefox due to intermittent PDP/cart setup closures.');

  const mainCart = new MainCart(page);
  const secondaryCart = new SecondaryCart(page);

  await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
  await addFirstProductToCart(page);

  await secondaryCart.waitForSecondaryCart();
  await secondaryCart.goToCart();

  await mainCart.validateBasicCartInfo();
  await expect(mainCart.cartDeliveryDate, 'The delivery date control should be visible in main cart').toBeVisible({ timeout: 10000 });

  const { currentDeliveryDate, dateSelected } = await mainCart.updateDeliveryDateFromCart();
  expect(currentDeliveryDate, 'The main cart should keep a delivery date value visible').toBeTruthy();
  if (dateSelected) {
    expect(currentDeliveryDate).not.toMatch(DELIVERY_DATE_PLACEHOLDER);
  }

  await mainCart.validateOrderSummaryInfo();
  await mainCart.validateButtonProceedToCheckout();

  const orderTotal = Number(await mainCart.getCartTotal());
  expect(orderTotal, 'The order total should remain available after editing delivery date').toBeGreaterThan(0);

  await Promise.race([
    mainCart.clearCartIfPresent(1).catch(() => {}),
    page.waitForTimeout(8000),
  ]);
});
