const { test, expect } = require('@playwright/test');
const { CatalogFilters, PRICE_RANGES } = require('../../../pages/components/catalog-filters');
const { catalogPath } = require('../../../helpers/routes.helper');

function isNavigationInterruption(error) {
  const message = String(error?.message || '').toLowerCase();
  return (
    message.includes('interrupted by another navigation') ||
    message.includes('err_aborted') ||
    message.includes('ns_binding_aborted') ||
    message.includes('frame was detached')
  );
}

function isLikelyPdpUrl(url) {
  return /\/florerias-[^/]+\/[^/?#]+\/[^/?#]+/i.test(String(url || ''));
}

async function expectCatalogListingContext(page, priceRange) {
  // El filtro debe evaluarse en el listado. Si terminamos en PDP, el test no debe
  // interpretar el precio del detalle como si fuera un resultado filtrado.
  expect(
    isLikelyPdpUrl(page.url()),
    `El filtro "${priceRange}" navego inesperadamente a PDP: ${page.url()}`
  ).toBe(false);

  await expect(
    page.locator('.d-flex.flex-column.ga-0.ga-md-1').first(),
    `El listado debe seguir visible despues de aplicar "${priceRange}"`
  ).toBeVisible({ timeout: 10000 });
}

async function openCatalogWithFilterControls(page, filters) {
  const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i).first();
  const badGatewayTitle = page.getByRole('heading', { name: /502 Bad Gateway/i }).first();

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page.goto(catalogPath, { waitUntil: 'domcontentloaded', timeout: 20000 });
    } catch (error) {
      if (!isNavigationInterruption(error)) {
        throw error;
      }
    }

    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

    const onErrorPage = Boolean(
      (await notFoundTitle.isVisible().catch(() => false)) ||
      (await badGatewayTitle.isVisible().catch(() => false))
    );
    if (onErrorPage) {
      await page.waitForTimeout(400);
      continue;
    }

    const priceVisible = await filters.priceButton.isVisible().catch(() => false);
    const hasProducts = await filters.productCards.first().isVisible().catch(() => false);
    if (priceVisible && hasProducts) {
      return true;
    }
  }

  return false;
}

// Objetivo:
// Validar que cada rango del filtro de precio del catalogo aplique correctamente.
// Validaciones clave:
// 1) Abrir catalogo con controles de filtros disponibles.
// 2) Aplicar cada rango de precio de forma independiente.
// 3) Confirmar que los productos visibles cumplen el rango seleccionado.
// 4) Confirmar que el listado conserva resultados utiles despues de filtrar.
test.describe('Catalog price range filters', () => {
  test.describe.configure({ mode: 'serial', timeout: 120000 });

  for (const priceRange of PRICE_RANGES) {
    test(`@regression @catalog @filters price filter "${priceRange}" should constrain visible product prices`, async ({ page }) => {
      const filters = new CatalogFilters(page);

      let baseCount = 0;

      await test.step('abrir catalogo y confirmar controles de filtro', async () => {
        // Cada rango se valida desde un catalogo limpio para evitar filtros acumulados.
        const catalogReady = await openCatalogWithFilterControls(page, filters);
        test.skip(!catalogReady, 'Los controles de filtro no estuvieron disponibles de forma consistente en esta ejecucion QA.');

        await filters.validateControlsVisible();
        baseCount = await filters.getProductCount();
        expect(baseCount, 'El catalogo debe tener productos antes de aplicar filtros').toBeGreaterThan(0);
      });

      await test.step(`aplicar rango de precio "${priceRange}"`, async () => {
        const filteredCount = await filters.selectPriceRange(priceRange, { baseCount });
        await expectCatalogListingContext(page, priceRange);
        expect(filteredCount, `El filtro "${priceRange}" debe conservar un conteo valido`).toBeGreaterThan(0);
      });

      await test.step(`validar precios visibles dentro de "${priceRange}"`, async () => {
        // La validacion toma una muestra visible del listing; si el filtro se rompe,
        // cualquier precio fuera del rango hace fallar el spec.
        await expectCatalogListingContext(page, priceRange);
        const visiblePrices = await filters.getFirstNPrices(8);
        expect(visiblePrices.length, `Debe haber precios visibles despues de aplicar "${priceRange}"`).toBeGreaterThan(0);
        expect(
          filters.matchesRangeSample(visiblePrices, priceRange),
          `Los precios visibles deben cumplir "${priceRange}". Precios: ${visiblePrices.join(', ')}`
        ).toBe(true);
      });
    });
  }
});
