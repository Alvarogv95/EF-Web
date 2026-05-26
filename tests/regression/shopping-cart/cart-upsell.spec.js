const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
} = require('../../helpers/cart-api.helper');

// Objetivo:
// Validar el flujo de cart upsell en regression para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

async function prepareCartWithOneProduct(page, context, mainCart) {
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
  await mainCart.clearCartIfPresent(20).catch(() => {});

  // Este spec valida upsell dentro del carrito; sembramos un producto estable por API
  // para no depender del flujo largo de catalogo/PDP y seleccion de fecha.
  const cartLocation = await resolveCartLocation(page, context);
  await seedCartWithKnownProduct(page, cartLocation);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });

  await mainCart.validateBasicCartInfo();
  await mainCart.validateOrderSummaryInfo();
}

test.afterEach(async ({ page }) => {
  const mainCart = new MainCart(page);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await mainCart.clearCartIfPresent(20).catch(() => {});
});

// Objetivo:
// Validar que el upsell del carrito ("Agrega un detalle"):
// 1) Muestra sugerencias visibles para complementar el regalo.
// 2) Abre el modal de "Complementa tu regalo" al pulsar "Ver más".
// 3) No altera el total/cantidad del carrito al solo abrir y cerrar el modal.
test('@regression @cart @additionals cart upsell should expose complementary suggestions and open dialog without changing summary', async ({ page, context, browserName }) => {
  test.setTimeout(120000);
  test.skip(browserName === 'firefox', 'Cart upsell regression is currently unstable on firefox due to intermittent browser/context closures during PDP/cart setup.');

  const mainCart = new MainCart(page);

  await test.step('prepare shopping cart with one base product', async () => {
    await prepareCartWithOneProduct(page, context, mainCart);
  });

  const initialItemCount = await mainCart.containerItems.count();
  const initialCartTotal = Number(await mainCart.getCartTotal());

  await test.step('validate upsell section renders complementary product cards', async () => {
    await mainCart.validateUpsellSectionVisible();

    const upsellCardsText = await mainCart.getUpsellProductCardTexts(5);
    expect(upsellCardsText, 'Upsell product cards should expose at least one complement option').not.toHaveLength(0);

    for (const cardText of upsellCardsText) {
      expect(
        cardText,
        `Upsell card should include product info and price signal. Received: ${cardText}`
      ).toMatch(/\$|\bMXN\b|\d{2,}/i);
    }
  });

  await test.step('open upsell dialog and validate available complement categories', async () => {
    await mainCart.openUpsellDialog();
    await expect(mainCart.upsellDialogTitle, 'Upsell dialog title should be visible').toBeVisible({ timeout: 10000 });

    const categoryCount = await mainCart.getUpsellDialogCategoryCount();
    expect(
      categoryCount,
      `Upsell dialog should expose multiple categories to complement the order (received ${categoryCount})`
    ).toBeGreaterThanOrEqual(5);

    const categoryLabels = await mainCart.upsellDialogCategoryButtons
      .evaluateAll((nodes) =>
        nodes
          .map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
      )
      .catch(() => []);

    expect(
      categoryLabels.length,
      `Upsell dialog categories should render readable labels: ${JSON.stringify(categoryLabels)}`
    ).toBeGreaterThanOrEqual(5);
  });

  await test.step('close dialog and ensure base cart summary remains unchanged', async () => {
    await mainCart.closeUpsellDialog();

    await mainCart.validateOrderSummaryInfo();
    const finalItemCount = await mainCart.containerItems.count();
    const finalCartTotal = Number(await mainCart.getCartTotal());

    expect(finalItemCount, 'Opening/closing upsell modal should not change the amount of items in cart').toBe(initialItemCount);
    expect(finalCartTotal, 'Opening/closing upsell modal should not change cart total').toBe(initialCartTotal);
  });

  await page.keyboard.press('Escape').catch(() => {});
});
