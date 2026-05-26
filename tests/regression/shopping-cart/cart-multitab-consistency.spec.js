const { test, expect } = require('@playwright/test');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');

// Objetivo:
// Validar el flujo de cart multitab consistency en regression para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function isNavigationInterruption(error) {
  const message = String(error?.message || '').toLowerCase();
  return (
    message.includes('interrupted by another navigation') ||
    message.includes('err_aborted') ||
    message.includes('ns_binding_aborted') ||
    message.includes('frame was detached')
  );
}

async function safeGoto(page, targetUrl, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      return;
    } catch (error) {
      if (!isNavigationInterruption(error) || attempt === attempts - 1) {
        throw error;
      }
      await page.waitForTimeout(500);
    }
  }
}

async function openShoppingCart(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
    const onCart = /\/shoppingcart/i.test(page.url());
    if (onCart) {
      return;
    }
    await page.waitForTimeout(500);
  }

  throw new Error(`Could not open /shoppingcart after retries. Current URL: ${page.url()}`);
}

async function waitForCartCountSync(page, mainCart, expectedCount, timeout = 25000) {
  const start = Date.now();

  while (Date.now() - start < timeout) {
    const currentCount = await mainCart.containerItems.count().catch(() => 0);
    if (currentCount === expectedCount) {
      return currentCount;
    }

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(600);
  }

  const finalCount = await mainCart.containerItems.count().catch(() => 0);
  throw new Error(`Cart sync timeout. Expected count=${expectedCount}, actual count=${finalCount}, URL=${page.url()}`);
}

async function validateEmptyCartResilient(page, mainCart) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const itemCount = await mainCart.containerItems.count().catch(() => -1);
    if (itemCount === 0) {
      const cartTitleVisible = await mainCart.titleShoppingCart.isVisible().catch(() => false);
      const emptyTitleVisible = await mainCart.cartEmptyTitle.isVisible().catch(() => false);
      const emptyDescriptionVisible = await mainCart.cartEmptyDescription.isVisible().catch(() => false);
      const hasReadableContent = await page
        .evaluate(() => (document.body?.innerText || '').trim().length > 20)
        .catch(() => false);

      if (cartTitleVisible || emptyTitleVisible || emptyDescriptionVisible || hasReadableContent) {
        return;
      }
    }

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(500);
  }

  const finalCount = await mainCart.containerItems.count().catch(() => -1);
  throw new Error(`Empty cart state did not stabilize after retries. count=${finalCount}, url=${page.url()}`);
}

// Objetivo:
// Validar consistencia del carrito entre dos pestañas activas del mismo contexto:
// 1) Agregar en pestaña A se refleja en pestaña B.
// 2) Quitar en pestaña B se refleja en pestaña A.
test('@regression @cart should keep shopping cart consistent across two tabs', async ({ page, context, browserName }) => {
  test.setTimeout(180000);
  test.skip(browserName === 'firefox', 'Cart multitab consistency is currently unstable on firefox.');

  const tabA = page;
  const tabB = await context.newPage();

  const mainCartA = new MainCart(tabA);
  const mainCartB = new MainCart(tabB);
  const secondaryCartA = new SecondaryCart(tabA);

  try {
    await test.step('prepare both tabs with clean shopping cart', async () => {
      await openShoppingCart(tabA);
      await mainCartA.clearCartIfPresent().catch(() => {});

      await openShoppingCart(tabB);
      await mainCartB.clearCartIfPresent().catch(() => {});

      const countA = await mainCartA.containerItems.count();
      const countB = await mainCartB.containerItems.count();
      expect(countA, 'Tab A cart should start empty before multitab validation').toBe(0);
      expect(countB, 'Tab B cart should start empty before multitab validation').toBe(0);
    });

    let productNameInTabA = '';
    await test.step('add one product in tab A and keep cart reference', async () => {
      await safeGoto(tabA, catalogPath);
      await addFirstProductToCart(tabA);
      await secondaryCartA.waitForSecondaryCart();
      await secondaryCartA.goToCart();

      await mainCartA.validateBasicCartInfo();
      productNameInTabA = (await mainCartA.getCartProductName()) || '';
      expect(productNameInTabA, 'Tab A should expose product name after adding to cart').toBeTruthy();
    });

    await test.step('validate add operation from tab A is reflected in tab B', async () => {
      await openShoppingCart(tabB);
      await waitForCartCountSync(tabB, mainCartB, 1, 30000);
      await mainCartB.validateBasicCartInfo();

      const productNameInTabB = (await mainCartB.getCartProductName()) || '';
      const normalizedA = normalizeText(productNameInTabA);
      const normalizedB = normalizeText(productNameInTabB);

      expect(productNameInTabB, 'Tab B should show a product name once cart syncs').toBeTruthy();
      expect(
        normalizedB.includes(normalizedA) || normalizedA.includes(normalizedB),
        `Tab B product does not match tab A item. A="${productNameInTabA}" B="${productNameInTabB}"`
      ).toBeTruthy();
    });

    await test.step('remove product in tab B', async () => {
      const countBeforeDelete = await mainCartB.containerItems.count();
      expect(countBeforeDelete, 'Tab B should have one item before delete').toBe(1);

      await mainCartB.deleteProduct();
      await expect
        .poll(async () => mainCartB.containerItems.count(), {
          timeout: 15000,
          message: 'Tab B cart item count did not decrease after deletion',
        })
        .toBeLessThan(countBeforeDelete);

      await waitForCartCountSync(tabB, mainCartB, 0, 25000);
      await validateEmptyCartResilient(tabB, mainCartB);
    });

    await test.step('validate remove operation from tab B is reflected in tab A', async () => {
      await openShoppingCart(tabA);
      await waitForCartCountSync(tabA, mainCartA, 0, 30000);
      await validateEmptyCartResilient(tabA, mainCartA);
    });
  } finally {
    await tabA.keyboard.press('Escape').catch(() => {});
    await tabB.keyboard.press('Escape').catch(() => {});

    await Promise.race([
      mainCartA.clearCartIfPresent().catch(() => {}),
      tabA.waitForTimeout(5000),
    ]);

    await Promise.race([
      mainCartB.clearCartIfPresent().catch(() => {}),
      tabB.waitForTimeout(5000),
    ]);

    await tabB.close().catch(() => {});
  }
});
