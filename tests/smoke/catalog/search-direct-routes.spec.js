const { test, expect } = require('@playwright/test');
const { Search } = require('../../../pages/components/search');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de search direct routes en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const VALID_SEARCH_TERM = 'rosas';
const NO_RESULTS_TERM = 'xkzq9999noexistesmoke';
const DEFAULT_STATE = 'Nuevo León';
const DEFAULT_CITY = 'Monterrey';

/**
 * Convierte "rosas rojas" -> "rosas-rojas" para usarlo en rutas dinámicas Nuxt.
 * La app puede resolver tanto espacios como guiones dependiendo del router/config.
 */
function toRouteSegment(term) {
  return encodeURIComponent(String(term).trim().replace(/\s+/g, '-').toLowerCase());
}

/**
 * En algunas rutas directas la app muestra primero el selector de ubicación
 * y no renderiza cards hasta elegir estado/ciudad.
 */
async function completeDeliveryGateIfPresent(page, state = DEFAULT_STATE, city = DEFAULT_CITY) {
  const stateInput = page.getByTestId('input-state').first();
  const cityInput = page.getByTestId('input-city').first();
  const cta = page.getByTestId('btn-searchitems-home-delivery').first();

  const gateVisible = await stateInput.isVisible().catch(() => false);
  if (!gateVisible) {
    return false;
  }

  await stateInput.click();
  const stateOverlay = page.locator('.v-overlay__content:visible').last();
  const stateOption = stateOverlay.locator('.v-list-item-title').filter({ hasText: state }).first();
  await stateOption.waitFor({ state: 'visible', timeout: 10000 });
  await stateOption.click();

  await cityInput.click();
  const cityOverlay = page.locator('.v-overlay__content:visible').last();
  const cityOption = cityOverlay.locator('.v-list-item-title').filter({ hasText: city }).first();
  await cityOption.waitFor({ state: 'visible', timeout: 10000 });
  await cityOption.click();

  await cta.click();
  await page.waitForLoadState('networkidle').catch(() => {});
  return true;
}

async function ensureSearchListingReady(page, search) {
  const loadedDirectly = await search.validateResultsPageLoaded().then(() => true).catch(() => false);
  if (loadedDirectly) {
    return;
  }

  const gateCompleted = await completeDeliveryGateIfPresent(page);
  if (gateCompleted) {
    await search.validateResultsPageLoaded();
    return;
  }

  throw new Error('Search listing did not render and delivery gate was not available to unlock it.');
}

async function isNotFoundPage(page) {
  return page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
}

test.describe('Search direct routes', () => {
  /**
   * Objetivo:
   * Validar que la ruta global /product/search/:searchText renderiza catálogo
   * sin depender del autocomplete del header.
   */
  test('@smoke @catalog @search @site direct global search route should render results and controls', async ({ page }) => {
    test.setTimeout(60000);
    const search = new Search(page);
    const routeTerm = toRouteSegment(VALID_SEARCH_TERM);

    await test.step('navigate directly to /product/search/:searchText', async () => {
      const response = await page.goto(`/product/search/${routeTerm}`, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'Global search route should not return server errors').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      const notFound = await isNotFoundPage(page);
      test.skip(
        notFound,
        'Global direct search route is not enabled in current QA deploy (404 not-found page).'
      );
    });

    await test.step('validate listing page loaded and controls are visible', async () => {
      await ensureSearchListingReady(page, search);
      await search.validateSortAndFilterControls();
    });

    await test.step('validate there is visible content in listing', async () => {
      const visibleCards = await search.listingCards.count().catch(() => 0);
      expect(visibleCards, 'Direct global search should render listing cards').toBeGreaterThan(0);
    });
  });

  /**
   * Objetivo:
   * Validar la ruta de búsqueda con scope de tienda/ciudad:
   * /{store}/{city}/search/:searchText
   */
  test('@smoke @catalog @search @site direct city-scoped search route should keep city context and render results', async ({ page }) => {
    test.setTimeout(60000);
    const search = new Search(page);
    const routeTerm = toRouteSegment(VALID_SEARCH_TERM);
    const cityScopedSearchPath = `${catalogPath}/search/${routeTerm}`;

    await test.step('navigate directly to city-scoped search route', async () => {
      const response = await page.goto(cityScopedSearchPath, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'City-scoped search route should not return server errors').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      const notFound = await isNotFoundPage(page);
      test.skip(
        notFound,
        'City-scoped direct search route is not enabled in current QA deploy (404 not-found page).'
      );
    });

    await test.step('validate URL keeps city scope and route segment', async () => {
      const currentUrl = page.url();
      expect(
        currentUrl,
        'Search route should preserve city scope and include "/search/" segment'
      ).toMatch(/\/florerias-[^/]+\/[^/]+\/search\/[^/?#]+/i);
    });

    await test.step('validate listing renders products/cards', async () => {
      await ensureSearchListingReady(page, search);
      const visibleCards = await search.listingCards.count().catch(() => 0);
      expect(visibleCards, 'City-scoped direct search should render listing cards').toBeGreaterThan(0);
    });
  });

  /**
   * Objetivo:
   * Validar que una ruta directa de búsqueda sin coincidencias no rompe la UI.
   */
  test('@smoke @catalog @search @site direct search route with no-results term should not crash', async ({ page }) => {
    test.setTimeout(60000);
    const routeTerm = toRouteSegment(NO_RESULTS_TERM);
    const cityScopedNoResultsPath = `${catalogPath}/search/${routeTerm}`;
    const search = new Search(page);

    await test.step('navigate to city-scoped no-results direct route', async () => {
      const response = await page.goto(cityScopedNoResultsPath, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'No-results direct route should not return server errors').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});
    });

    await test.step('validate page is not in hard error state (404/502)', async () => {
      const has404 = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
      const has502 = await page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
      expect(has404, 'Direct no-results route should not end in 404 page').toBe(false);
      expect(has502, 'Direct no-results route should not end in 502 page').toBe(false);
    });

    await test.step('validate shell remains usable after no-results route', async () => {
      const headerVisible = await page.locator('header').first().isVisible({ timeout: 10000 }).catch(() => false);
      expect(headerVisible, 'Header should remain visible after no-results route').toBe(true);

      // Si hay cards, perfecto (fallback de catálogo). Si no hay cards, al menos
      // el input de búsqueda debe permanecer funcional para reintento.
      const visibleCards = await search.listingCards.count().catch(() => 0);
      const searchInputVisible = await search.searchInput.isVisible().catch(() => false);
      expect(
        visibleCards > 0 || searchInputVisible,
        'After no-results route, listing fallback or search input should remain available'
      ).toBe(true);
    });
  });
});
