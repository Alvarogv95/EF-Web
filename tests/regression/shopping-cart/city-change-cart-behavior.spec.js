const { test, expect } = require('@playwright/test');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const {
  LocationSelector,
  LOCATION_MONTERREY,
  LOCATION_GUADALAJARA,
} = require('../../../pages/components/location-selector');

// Objetivo:
// Validar el flujo de city change cart behavior en regression para el modulo de shopping-cart.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const EXPECTED_CART_BEHAVIOR = (process.env.CITY_CHANGE_CART_BEHAVIOR || 'either').trim().toLowerCase();
const VALID_CART_BEHAVIORS = new Set(['persist', 'clear', 'either']);

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

async function openLocationDialogFromCart(mainCart, locationSelector) {
  const cityTrigger = await mainCart.resolveCartCitySelectedLocator();
  await expect(cityTrigger, 'The cart city selector should be visible before changing location').toBeVisible({ timeout: 10000 });
  await expect(cityTrigger, 'The cart city selector should be enabled before changing location').toBeEnabled({ timeout: 10000 });

  for (let attempt = 0; attempt < 3; attempt++) {
    await mainCart.page.keyboard.press('Escape').catch(() => {});
    await cityTrigger.scrollIntoViewIfNeeded().catch(() => {});

    const opened = await cityTrigger
      .click({ timeout: 4000 })
      .then(async () => {
        await locationSelector.dialog.waitFor({ state: 'visible', timeout: 7000 });
        return true;
      })
      .catch(async () => {
        return cityTrigger
          .click({ force: true, timeout: 4000 })
          .then(async () => {
            await locationSelector.dialog.waitFor({ state: 'visible', timeout: 7000 });
            return true;
          })
          .catch(() => false);
      });

    if (opened) {
      return;
    }

    await mainCart.page.waitForTimeout(250);
  }

  throw new Error('Could not open the location dialog from shopping cart after retries.');
}

// Objetivo:
// Validar comportamiento del carrito cuando el usuario cambia de ciudad con carrito ya cargado.
// El flujo acepta dos politicas de negocio:
// - persist: el producto se conserva en carrito tras el cambio de ciudad.
// - clear: el carrito se limpia tras el cambio de ciudad.
// Si no hay definicion final, usar CITY_CHANGE_CART_BEHAVIOR=either para aceptar cualquiera.
test('@regression @cart @location should keep or clear cart when city changes with loaded cart', async ({ page, browserName }) => {
  test.setTimeout(180000);
  test.skip(browserName === 'firefox', 'City-change cart behavior is currently unstable on firefox due to flaky location dialog interactions.');

  if (!VALID_CART_BEHAVIORS.has(EXPECTED_CART_BEHAVIOR)) {
    throw new Error(
      `Invalid CITY_CHANGE_CART_BEHAVIOR="${EXPECTED_CART_BEHAVIOR}". Use one of: persist, clear, either.`
    );
  }

  const mainCart = new MainCart(page);
  const secondaryCart = new SecondaryCart(page);
  const locationSelector = new LocationSelector(page);

  let initialProductName = '';
  let initialProductTotal = 0;

  await test.step('prepare a clean cart and add one product in Monterrey', async () => {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
    await mainCart.clearCartIfPresent().catch(() => {});

    await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page, 'The test should start from Monterrey catalog before changing city').toHaveURL(/monterrey/i, {
      timeout: 15000,
    });

    await addFirstProductToCart(page);
    await secondaryCart.waitForSecondaryCart();
    await secondaryCart.goToCart();

    await mainCart.validateBasicCartInfo();
    await mainCart.validateSendToInfo();

    initialProductName = await mainCart.getCartProductName();
    initialProductTotal = Number(await mainCart.getCartTotal());

    const initialCity = normalizeText(await mainCart.getCartCitySelected());
    expect(initialProductName, 'The cart should contain a product before changing city').toBeTruthy();
    expect(initialProductTotal, 'The cart total should be greater than zero before changing city').toBeGreaterThan(0);
    expect(
      initialCity,
      'The initial cart location should point to Monterrey/Nuevo Leon before city change'
    ).toMatch(/monterrey|nuevo leon/);
  });

  await test.step('change city from cart to Guadalajara', async () => {
    await openLocationDialogFromCart(mainCart, locationSelector);
    await locationSelector.selectLocationInDialog(
      LOCATION_GUADALAJARA.state,
      LOCATION_GUADALAJARA.city
    );

    await page.waitForURL(/guadalajara|jalisco/i, { timeout: 15000 }).catch(() => {});
    console.log(`   URL after city change click: ${page.url()}`);
  });

  let outcome = 'clear';
  await test.step('validate cart outcome after city change', async () => {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

    const itemsAfterChange = await mainCart.containerItems.count();

    if (itemsAfterChange > 0) {
      outcome = 'persist';
      await mainCart.validateBasicCartInfo();
      await mainCart.validateSendToInfo();

      const productNameAfterChange = await mainCart.getCartProductName();
      const productTotalAfterChange = Number(await mainCart.getCartTotal());
      const cityAfterChange = normalizeText(await mainCart.getCartCitySelected());

      expect(
        productNameAfterChange,
        'When cart persists, product name should remain consistent after city change'
      ).toContain(initialProductName);
      expect(
        productTotalAfterChange,
        'When cart persists, total should remain valid after city change'
      ).toBeGreaterThan(0);
      expect(
        cityAfterChange,
        'Cart delivery city should reflect Guadalajara/Jalisco after city change'
      ).toMatch(/guadalajara|jalisco/);

      await mainCart.clearCartIfPresent().catch(() => {});
    } else {
      outcome = 'clear';
      await mainCart.validateEmptyCartState();
    }

    console.log(`   Detected cart outcome after city change: ${outcome}`);
  });

  await test.step('assert outcome against expected policy', async () => {
    if (EXPECTED_CART_BEHAVIOR === 'persist') {
      expect(
        outcome,
        'Expected cart persistence policy after city change, but cart was cleared.'
      ).toBe('persist');
      return;
    }

    if (EXPECTED_CART_BEHAVIOR === 'clear') {
      expect(
        outcome,
        'Expected cart cleanup policy after city change, but cart persisted.'
      ).toBe('clear');
      return;
    }

    expect(
      ['persist', 'clear'],
      'Cart outcome should resolve to either "persist" or "clear" after city change.'
    ).toContain(outcome);
  });
});
