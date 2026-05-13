const { test, expect } = require('@playwright/test');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const t = require('../../../helpers/storefront.testids');
const {
  clickViewGiftsFromHome,
  selectHomeDeliveryDate,
  selectHomeLocation,
} = require('../../helpers/home-shipping-selector.helper');

// Objetivo:
// Validar el flujo de secondary cart quantity en smoke para el modulo de shopping-cart.
// Validaciones clave:
// 1) En PDP se agrega un producto al carrito.
// 2) En secondary cart, "+" cambia cantidad de 1 a 2.
// 3) En secondary cart, "-" regresa cantidad de 2 a 1.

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
  const addToCartByClass = page.locator(
    '.v-btn.v-btn--icon.v-btn--density-comfortable.v-btn--variant-text.text-none.body-1-regular'
  ).first();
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

async function closeAddedToCartModalAndOpenHeaderCart(page) {
  const addedDialog = page.getByRole('dialog').filter({ hasText: /Agregaste al carrito/i }).first();
  const hasAddedDialog = await addedDialog.isVisible().catch(() => false);

  if (hasAddedDialog) {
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

  await waitForHeaderCartBadge(page);

  const cartIconButton = page.getByTestId(t.cart.icon).first();
  await expect(cartIconButton, 'Header cart icon should be visible after PDP add-to-cart').toBeVisible({
    timeout: 12000,
  });
  await openHeaderCartOverlay(page, cartIconButton);
}

async function openHeaderCartOverlay(page, cartIconButton) {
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

    if (opened) {
      await visualPause(page);
      return;
    }
  }

  throw new Error('Header secondary cart overlay did not open with products after retries.');
}

test.describe('Secondary cart quantity controls', () => {
  test.beforeEach(({ }, testInfo) => {
    testInfo.skip(
      testInfo.project.name !== 'chromium',
      'Secondary cart quantity controls are currently stabilized on chromium only.'
    );
  });

  test('@smoke home location + pdp add-to-cart should allow + and - in secondary cart', async ({ page }) => {
    test.setTimeout(120000);
    const mainCart = new MainCart(page);

    await test.step('select state/city/day and open a catalog product', async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await openFirstProductFromCatalog(page);
    });

    await test.step('click add-to-cart from PDP and open header secondary cart', async () => {
      await addFromPdp(page);
      await closeAddedToCartModalAndOpenHeaderCart(page);
    });

    const secondaryMenuOverlay = page
      .locator('.v-overlay__content:visible')
      .filter({ has: page.getByTestId(t.cart.goToCart).first() })
      .first();

    await expect(secondaryMenuOverlay, 'Header secondary cart overlay should be visible').toBeVisible({
      timeout: 15000,
    });

    const quantityContainer = secondaryMenuOverlay
      .locator('.quantity-input-field-container.rounded.d-flex.body-2-semibold')
      .first()
      .or(secondaryMenuOverlay.locator('.quantity-input-field-container').first());
    const quantityInput = quantityContainer.locator('input[inputmode="numeric"]').first();
    const plusButton = quantityContainer.getByRole('button', { name: '+' }).first();
    const minusButton = quantityContainer.getByRole('button', { name: '-' }).first();

    await test.step('validate quantity controls are visible in secondary cart', async () => {
      await expect(quantityContainer, 'Secondary cart should expose quantity container').toBeVisible({ timeout: 12000 });
      await expect(quantityInput, 'Secondary cart should expose quantity input').toBeVisible({ timeout: 12000 });
      await expect(plusButton, 'Secondary cart should expose "+" button').toBeVisible({ timeout: 12000 });
      await expect(minusButton, 'Secondary cart should expose "-" button').toBeVisible({ timeout: 12000 });
      await expect(quantityInput, 'Initial quantity in secondary cart should be 1').toHaveValue('1');
    });

    await test.step('click "+" and validate quantity changes from 1 to 2', async () => {
      await expect(plusButton).toBeEnabled({ timeout: 10000 });
      await visualPause(page);
      await plusButton.click({ timeout: 5000 }).catch(async () => {
        await plusButton.click({ force: true, timeout: 5000 });
      });
      await visualPause(page, VISUAL_DELAY_MS + 500);
      await expect(quantityInput, 'Quantity should be 2 after clicking "+"').toHaveValue('2', { timeout: 15000 });
    });

    await test.step('click "-" and validate quantity changes from 2 to 1', async () => {
      await expect(minusButton).toBeEnabled({ timeout: 10000 });
      await visualPause(page);
      await minusButton.click({ timeout: 5000 }).catch(async () => {
        await minusButton.click({ force: true, timeout: 5000 });
      });
      await visualPause(page, VISUAL_DELAY_MS + 500);
      await expect(quantityInput, 'Quantity should be 1 after clicking "-"').toHaveValue('1', { timeout: 15000 });
    });

    await test.step('cleanup cart state', async () => {
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await mainCart.clearCartIfPresent().catch(() => {});
    });
  });
});
