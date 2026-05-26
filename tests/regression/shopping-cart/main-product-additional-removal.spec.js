const { test, expect } = require('@playwright/test');
const { catalogPath } = require('../../../helpers/routes.helper');
const { openFirstProductDetailsFromListing } = require('../../../helpers/product-details.helper');
const { SelectDate } = require('../../../helpers/DateToday.helper');
const { DetailsProducto } = require('../../../pages/detailsProduct');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

async function addMainProductFromPdp(page, detailsProduct, secondaryCart) {
  await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
  await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);
  await detailsProduct.waitForLoaded();

  await detailsProduct.clickAddToCart();

  const deliveryDateDialog = detailsProduct.getDeliveryDateDialog();
  if (await deliveryDateDialog.isVisible().catch(() => false)) {
    // El PDP puede pedir fecha al agregar; seleccionamos la primera fecha disponible del helper compartido.
    await SelectDate(page);
    await deliveryDateDialog.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
  }

  await secondaryCart.waitForSecondaryCart();
}

async function getAdditionalProductCards(secondaryCart) {
  return secondaryCart.container
    .locator('article')
    .filter({ hasText: /\$|\bMXN\b/i });
}

async function findClickableAdditionalCard(secondaryCart) {
  const productCards = await getAdditionalProductCards(secondaryCart);
  const cardsCount = await productCards.count().catch(() => 0);
  const preferredProductPattern = /brownies|globo|peluche|pastel|chocolate|botana/i;

  for (let index = 0; index < cardsCount; index++) {
    const card = productCards.nth(index);
    const cardText = normalizeText(await card.innerText().catch(() => ''));

    if (!cardText || /Agregaste al carrito|Resumen del pedido|Ir al carrito/i.test(cardText)) {
      continue;
    }

    if (preferredProductPattern.test(cardText)) {
      return {
        card,
        productName: cardText.split(/\n|\$/)[0].trim(),
      };
    }
  }

  const fallbackCard = productCards.first();
  const fallbackText = normalizeText(await fallbackCard.innerText().catch(() => ''));

  if (!fallbackText) {
    return null;
  }

  return {
    card: fallbackCard,
    productName: fallbackText.split(/\n|\$/)[0].trim(),
  };
}

async function getCartBadgeCount(page) {
  const cartButton = page.getByRole('button', { name: /abrir carrito de compras/i }).first();
  const badgeText = ((await cartButton.locator('[role="status"]').first().textContent({ timeout: 1200 }).catch(() => '')) || '')
    .replace(/[^0-9]/g, '');
  return badgeText ? Number(badgeText) : 0;
}

async function addFirstAdditionalFromSecondaryCart(secondaryCart) {
  await expect(secondaryCart.container.getByText(/Complementa tu regalo/i), 'El modal debe mostrar la seccion de adicionales').toBeVisible({
    timeout: 15000,
  });

  const additional = await findClickableAdditionalCard(secondaryCart);
  expect(additional, 'Debe existir al menos un adicional disponible para seleccionar').toBeTruthy();

  const previousBadgeCount = await getCartBadgeCount(secondaryCart.page);
  await additional.card.scrollIntoViewIfNeeded().catch(() => {});
  await additional.card.click({ timeout: 5000 }).catch(async () => {
    await additional.card.click({ force: true, timeout: 5000 });
  });

  const additionalDetail = secondaryCart.page
    .locator('.v-overlay__content:visible')
    .filter({ hasText: new RegExp(additional.productName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })
    .last();
  const addAdditionalButton = additionalDetail
    .getByRole('button', { name: /agregar al carrito/i })
    .first()
    .or(secondaryCart.page.getByRole('button', { name: /agregar al carrito/i }).last());

  await expect(addAdditionalButton, 'El detalle del adicional debe mostrar boton "Agregar al carrito"').toBeVisible({
    timeout: 15000,
  });
  await expect(addAdditionalButton, 'El boton para agregar adicional debe estar habilitado').toBeEnabled({
    timeout: 15000,
  });

  await addAdditionalButton.click({ timeout: 5000 }).catch(async () => {
    await addAdditionalButton.click({ force: true, timeout: 5000 });
  });

  await expect
    .poll(async () => getCartBadgeCount(secondaryCart.page), {
      timeout: 15000,
      message: 'El adicional debe reflejarse en el secondary cart despues de agregarlo',
    })
    .toBeGreaterThan(previousBadgeCount);

  return additional.productName;
}

async function getCartItemsSnapshot(mainCart) {
  const count = await mainCart.containerItems.count().catch(() => 0);
  const items = [];

  for (let index = 0; index < count; index++) {
    const row = mainCart.containerItems.nth(index);
    const text = normalizeText(await row.innerText().catch(() => ''));
    if (text) {
      items.push({ row, text });
    }
  }

  return items;
}

async function deleteMainProductRow(mainCart) {
  const items = await getCartItemsSnapshot(mainCart);
  expect(items.length, 'El carrito debe mostrar producto principal y adicional antes de eliminar').toBeGreaterThanOrEqual(2);

  const mainItem = items[0];
  const deleteButton = mainItem.row
    .getByTestId('remove-product-button')
    .first()
    .or(mainItem.row.getByRole('button', { name: /eliminar|borrar|quitar|remove/i }).first())
    .or(mainItem.row.locator('button').last());

  await mainItem.row.scrollIntoViewIfNeeded().catch(() => {});
  await expect(deleteButton, 'El producto principal debe exponer boton para eliminar').toBeVisible({ timeout: 10000 });
  await deleteButton.click({ timeout: 5000 }).catch(async () => {
    await deleteButton.click({ force: true, timeout: 5000 });
  });
}

test.afterEach(async ({ page }) => {
  const mainCart = new MainCart(page);
  await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await mainCart.clearCartIfPresent(10).catch(() => {});
});

// Objetivo:
// Validar que al eliminar un producto principal del carrito se eliminen tambien sus adicionales.
// Validaciones clave:
// 1) Seleccionar un producto desde catalogo/PDP y agregarlo al carrito.
// 2) Agregar un producto adicional desde "Complementa tu regalo".
// 3) Entrar al carrito y confirmar que existen producto principal + adicional.
// 4) Eliminar el producto principal y validar que no quede ningun adicional asociado en el carrito.
test('@regression @cart @additionals @catalog removing main cart product should remove its additional products', async ({ page, browserName }) => {
  test.setTimeout(180000);
  test.skip(browserName === 'firefox', 'Additional product removal regression is stabilized on chromium/webkit only for now.');

  const detailsProduct = new DetailsProducto(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  let additionalProductName = '';

  await test.step('limpiar carrito antes de preparar el flujo', async () => {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await mainCart.clearCartIfPresent(10).catch(() => {});
  });

  await test.step('agregar producto principal desde PDP', async () => {
    // Abrimos catalogo, entramos al primer PDP estable, seleccionamos fecha si el sitio la solicita y agregamos el principal.
    await addMainProductFromPdp(page, detailsProduct, secondaryCart);
    await secondaryCart.validateBasicProductInfo();
  });

  await test.step('agregar adicional desde Complementa tu regalo', async () => {
    // En el secondary cart elegimos el primer adicional disponible para validar la relacion padre-adicional.
    additionalProductName = await addFirstAdditionalFromSecondaryCart(secondaryCart);
    expect(additionalProductName, 'El nombre del adicional agregado debe existir').toBeTruthy();
  });

  await test.step('validar producto principal y adicional en carrito principal', async () => {
    await secondaryCart.goToCart();
    await mainCart.validateBasicCartInfo();

    const items = await getCartItemsSnapshot(mainCart);
    expect(items.length, 'El carrito debe contener producto principal y adicional antes de eliminar').toBeGreaterThanOrEqual(2);
    expect(
      items.some(({ text }) => text.toLowerCase().includes(additionalProductName.toLowerCase())),
      `El carrito debe listar el adicional agregado: ${additionalProductName}`
    ).toBe(true);
  });

  await test.step('eliminar producto principal y validar que desaparecen sus adicionales', async () => {
    // Al borrar el producto padre, la regla esperada es que el carrito remueva tambien sus productos adicionales.
    const initialItems = await mainCart.containerItems.count();
    await deleteMainProductRow(mainCart);

    await expect
      .poll(async () => {
        const items = await getCartItemsSnapshot(mainCart);
        return {
          count: items.length,
          hasAdditional: items.some(({ text }) => text.toLowerCase().includes(additionalProductName.toLowerCase())),
        };
      }, {
        timeout: 20000,
        message: 'Eliminar el principal debe quitar tambien el adicional asociado',
      })
      .toEqual({ count: 0, hasAdditional: false });

    expect(initialItems, 'La precondicion debe tener al menos dos items antes de eliminar').toBeGreaterThanOrEqual(2);
  });
});
