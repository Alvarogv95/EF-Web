const { test } = require('@playwright/test');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { MainCart } = require('../../pages/main.cart');
const { addFirstProductToCart } = require('../../helpers/catalog.helpers');
const { catalogPath } = require('../../helpers/routes.helper');

// Objetivo:
// Verificar que eliminar un producto desde secondary cart
// deje el carrito principal en estado vacio.
// Validaciones clave:
// 1) El secondary cart muestra producto y permite eliminarlo.
// 2) Al abrir /shoppingcart se muestra empty state.
test('@smoke should remove product from secondary cart and keep main cart empty', async ({ page }) => {
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);

  await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
  await addFirstProductToCart(page);

  await secondaryCart.waitForSecondaryCart();
  await secondaryCart.validateBasicProductInfo();
  await secondaryCart.deleteProduct();

  await page.keyboard.press('Escape').catch(() => {});
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
  await mainCart.validateEmptyCartState();
});
