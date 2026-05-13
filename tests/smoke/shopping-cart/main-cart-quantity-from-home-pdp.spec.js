const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const t = require('../../../helpers/storefront.testids');
const {
  clickViewGiftsFromHome,
  selectHomeDeliveryDate,
  selectHomeLocation,
} = require('../../helpers/home-shipping-selector.helper');

// Objetivo:
// Validar el flujo de main cart quantity from home pdp en smoke para el modulo de shopping-cart.
// Validaciones clave:
// 1) Seleccionar estado, ciudad y fecha en home antes de navegar al PDP.
// 2) Agregar producto desde PDP y navegar al main cart.
// 3) En main cart, "+" sube cantidad de 1 a 2 y "-" la regresa de 2 a 1.

const DEFAULT_STATE = 'Nuevo León';
const DEFAULT_CITY = 'Monterrey';
const VISUAL_DELAY_MS = Number(process.env.EF_VISUAL_DELAY_MS || 2200);

async function visualPause(page, ms = VISUAL_DELAY_MS) {
  await page.waitForTimeout(ms);
}

async function openFirstProductFromCatalog(page) {
  await selectHomeLocation(page, DEFAULT_STATE, DEFAULT_CITY);
  await visualPause(page);
  await selectHomeDeliveryDate(page);
  await visualPause(page);
  await clickViewGiftsFromHome(page);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await visualPause(page);

  const firstProductLink = page.locator('article a[href^="/florerias-"]').first();
  await expect(firstProductLink, 'Listing should expose first product link').toBeVisible({ timeout: 15000 });
  await visualPause(page);
  await firstProductLink.click();
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await visualPause(page);
}

async function addFromPdp(page) {
  const addToCartByClass = page
    .locator('.v-btn.v-btn--icon.v-btn--density-comfortable.v-btn--variant-text.text-none.body-1-regular')
    .first();
  const addToCartByTestId = page.getByTestId(t.product.addToCartButton).first();
  const addToCartButton = (await addToCartByClass.isVisible().catch(() => false))
    ? addToCartByClass
    : addToCartByTestId;

  await expect(addToCartButton, 'PDP add-to-cart button should be visible').toBeVisible({ timeout: 15000 });
  await expect(addToCartButton, 'PDP add-to-cart button should be enabled').toBeEnabled({ timeout: 15000 });
  await visualPause(page);
  await addToCartButton.click({ timeout: 8000 }).catch(async () => {
    await addToCartButton.click({ force: true, timeout: 8000 });
  });
  await visualPause(page, VISUAL_DELAY_MS + 500);
}

async function waitForHeaderCartBadge(page) {
  const cartIconButton = page.getByTestId(t.cart.icon).first();
  await expect(cartIconButton, 'Header cart icon should be visible').toBeVisible({ timeout: 12000 });

  await expect
    .poll(
      async () => {
        const badgeText = ((await cartIconButton.locator('[role="status"]').first().textContent().catch(() => '')) || '')
          .replace(/[^0-9]/g, '');
        return badgeText ? Number(badgeText) : 0;
      },
      {
        timeout: 20000,
        message: 'Header cart badge should reflect at least one product after add-to-cart',
      }
    )
    .toBeGreaterThan(0);
}

async function closeAddedToCartModal(page) {
  const addedDialog = page.getByRole('dialog').filter({ hasText: /Agregaste al carrito/i }).first();
  const hasAddedDialog = await addedDialog.isVisible().catch(() => false);
  if (!hasAddedDialog) return;

  const closeModalButton = addedDialog.getByRole('button', { name: /cerrar ventana emergente|cerrar/i }).first();
  if (await closeModalButton.isVisible().catch(() => false)) {
    await visualPause(page);
    await closeModalButton.click({ timeout: 5000 }).catch(async () => {
      await closeModalButton.click({ force: true, timeout: 5000 });
    });
  } else {
    await page.keyboard.press('Escape').catch(() => {});
  }

  await addedDialog.waitFor({ state: 'hidden', timeout: 12000 }).catch(() => {});
}

async function openMainCartFromHeader(page) {
  const cartIconButton = page.getByTestId(t.cart.icon).first();
  const headerOverlay = page
    .locator('.v-overlay__content:visible')
    .filter({ has: page.getByTestId(t.cart.goToCart).first() })
    .first();

  for (let attempt = 0; attempt < 3; attempt++) {
    await visualPause(page);
    await cartIconButton.click({ timeout: 5000 }).catch(async () => {
      await cartIconButton.click({ force: true, timeout: 5000 });
    });

    const opened = await headerOverlay
      .waitFor({ state: 'visible', timeout: 7000 })
      .then(() => true)
      .catch(() => false);
    if (opened) break;
    if (attempt === 2) {
      // Fallback estable: algunos runs dejan el icono en estado activo pero sin render
      // del overlay completo. En ese caso navegamos directo al main cart.
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await expect(page).toHaveURL(/\/shoppingcart/, { timeout: 15000 });
      return;
    }
  }

  const goToCartButton = headerOverlay.getByTestId(t.cart.goToCart).first();
  await expect(goToCartButton, 'Header overlay should expose "Ir al carrito" button').toBeVisible({ timeout: 10000 });
  await visualPause(page);
  await goToCartButton.click({ timeout: 5000 }).catch(async () => {
    await goToCartButton.click({ force: true, timeout: 5000 });
  });
  await expect(page).toHaveURL(/\/shoppingcart/, { timeout: 15000 });
}

test.describe('Main cart quantity controls from home PDP flow', () => {
  test.beforeEach(({ }, testInfo) => {
    testInfo.skip(
      testInfo.project.name !== 'chromium',
      'Main cart quantity from home/PDP is currently stabilized on chromium only.'
    );
  });

  test('@smoke main cart should update quantity with + and - after home->pdp flow', async ({ page }) => {
    test.setTimeout(120000);
    const mainCart = new MainCart(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await openFirstProductFromCatalog(page);
    await addFromPdp(page);
    await closeAddedToCartModal(page);
    await waitForHeaderCartBadge(page);
    await openMainCartFromHeader(page);

    await test.step('validate main cart starts at quantity 1', async () => {
      await mainCart.validateBasicCartInfo();
      await expect(mainCart.cartProductSpinner).toHaveValue('1', { timeout: 10000 });
    });

    await test.step('click "+" in main cart and validate quantity becomes 2', async () => {
      await expect(mainCart.cartIncreaseButton).toBeEnabled({ timeout: 10000 });
      await visualPause(page);
      await mainCart.cartIncreaseButton.click({ timeout: 5000 }).catch(async () => {
        await mainCart.cartIncreaseButton.click({ force: true, timeout: 5000 });
      });
      await visualPause(page, VISUAL_DELAY_MS + 500);
      await expect(mainCart.cartProductSpinner).toHaveValue('2', { timeout: 15000 });
    });

    await test.step('click "-" in main cart and validate quantity returns to 1', async () => {
      await expect(mainCart.cartDecreaseButton).toBeEnabled({ timeout: 10000 });
      await visualPause(page);
      await mainCart.cartDecreaseButton.click({ timeout: 5000 }).catch(async () => {
        await mainCart.cartDecreaseButton.click({ force: true, timeout: 5000 });
      });
      await visualPause(page, VISUAL_DELAY_MS + 500);
      await expect(mainCart.cartProductSpinner).toHaveValue('1', { timeout: 15000 });
    });

    await test.step('cleanup cart state', async () => {
      await mainCart.clearCartIfPresent().catch(() => {});
    });
  });
});
