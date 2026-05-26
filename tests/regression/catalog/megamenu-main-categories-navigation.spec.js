const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { Megamenu, MAIN_CATEGORIES } = require('../../../pages/components/megamenu');

// Objetivo:
// Validar que todas las categorías principales del megamenu naveguen correctamente.
// Validaciones clave:
// 1) Cada categoría principal visible en el megamenu responde al click.
// 2) La navegación llega al listado esperado para esa categoría.
// 3) El listado resultante renderiza productos visibles.

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getExpectedPathRegex(href) {
  const path = String(href || '').split('?')[0];
  return new RegExp(escapeRegExp(path), 'i');
}

async function validateListingHasProducts(page, categoryName) {
  const productCards = page.locator('article:has(img), [test-id="product-card"], .product-card');
  await expect(
    productCards.first(),
    `El listado de "${categoryName}" debe mostrar al menos un producto`
  ).toBeVisible({ timeout: 20000 });

  const count = await productCards.count();
  expect(count, `El listado de "${categoryName}" debe tener productos`).toBeGreaterThan(0);
}

test.describe('Megamenu — navegación de categorías principales', () => {
  test.describe.configure({ mode: 'serial' });

  for (const category of MAIN_CATEGORIES) {
    test(`@regression @catalog @megamenu megamenu category "${category.name}" should navigate to listing`, async ({ page, browserName }) => {
      test.setTimeout(90000);
      test.skip(browserName !== 'chromium', 'La navegación completa del megamenu se estabiliza en chromium.');

      const home = new HomePage(page);
      const megamenu = new Megamenu(page);
      const expectedPath = getExpectedPathRegex(category.href);

      await test.step('abrir home y validar megamenu visible', async () => {
        await home.goto();
        await megamenu.validateMegamenuVisible();
      });

      await test.step(`hacer click en categoría "${category.name}"`, async () => {
        await megamenu.clickCategory(category.name);
        await megamenu.handleDeliveryDialogIfPresent();
      });

      await test.step('validar navegación y productos del listado', async () => {
        await expect(
          page,
          `La categoría "${category.name}" debe navegar al path esperado`
        ).toHaveURL(expectedPath, { timeout: 20000 });

        await validateListingHasProducts(page, category.name);
      });
    });
  }
});
