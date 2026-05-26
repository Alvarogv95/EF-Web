const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { Search } = require('../../../pages/components/search');

const SEARCH_TERM = 'peluches';

function isProductSearchResponse(response) {
  const request = response.request();
  const url = new URL(response.url());
  const searchParam = (url.searchParams.get('q') || '').toLowerCase();

  return request.method() === 'GET'
    && url.pathname === '/api/search'
    && searchParam === SEARCH_TERM;
}

async function waitForProductSearchResponse(page) {
  return page.waitForResponse(
    (response) => response.status() === 200 && isProductSearchResponse(response),
    { timeout: 20000 }
  ).catch(() => null);
}

async function submitSearchFromHome(page, search) {
  await search.validateSearchBarVisible();
  await search.searchInput.click();
  await search.searchInput.fill('');

  const searchResponsePromise = waitForProductSearchResponse(page);
  await search.searchInput.pressSequentially(SEARCH_TERM, { delay: 60 });
  await search.validateAutocompleteVisible();

  return searchResponsePromise;
}

// Objetivo:
// Validar el flujo real del buscador desde home:
// 1) Escribir un termino valido en el input del header.
// 2) Confirmar que el autocomplete consulta /api/search.
// 3) Confirmar que el API y la UI regresan categorias/productos para esa busqueda.
test('@smoke @catalog @search @home home search should return product results for peluches', async ({ page }) => {
  test.setTimeout(90000);

  const home = new HomePage(page);
  const search = new Search(page);

  let searchResponse;

  await test.step('abrir home y enviar busqueda desde el header', async () => {
    // Usamos el home porque este spec cubre el flujo visible que usa el cliente.
    await home.goto();
    searchResponse = await submitSearchFromHome(page, search);
    expect(searchResponse, `La busqueda "${SEARCH_TERM}" debe disparar /api/search`).toBeTruthy();
  });

  await test.step('validar que el API regreso categorias y productos para la busqueda', async () => {
    // El contrato minimo del bug es que el buscador no quede en cero resultados.
    const body = await searchResponse.json();
    expect(body.categories?.count, `El API debe regresar categorias para "${SEARCH_TERM}"`).toBeGreaterThan(0);
    expect(body.products?.count, `El API debe regresar productos para "${SEARCH_TERM}"`).toBeGreaterThan(0);
    expect(Array.isArray(body.products?.items), 'El API debe regresar una lista de productos').toBe(true);
    expect(body.products.items.length, 'La respuesta debe incluir al menos un producto visible').toBeGreaterThan(0);
  });

  await test.step('validar que el autocomplete muestra resultados relacionados', async () => {
    // La UI debe reflejar la busqueda y mostrar sugerencias visibles como en home.
    await search.validateCategorySuggestions();
    await search.validateProductSuggestions();

    const visibleSuggestionNames = await search.resultsContainer
      .locator('a.result-category, a.result-product')
      .evaluateAll((nodes) => nodes.map((node) => (node.textContent || '').trim()).filter(Boolean));

    expect(
      visibleSuggestionNames.some((name) => /peluche/i.test(name)),
      `Las sugerencias visibles deben incluir resultados relacionados con "${SEARCH_TERM}": ${JSON.stringify(visibleSuggestionNames)}`
    ).toBe(true);
  });
});
