/**
 * Product Search API — GET /api/product/query (search variant)
 *
 * The same /api/product/query endpoint used for category browsing also handles
 * free-text search when the `search` query param is provided. The storefront
 * calls it from the search results page (/search?q=...).
 *
 * This spec focuses specifically on the search behaviour — i.e. results
 * filtering by keyword, empty-results handling, and the `suggestIfEmpty` flag
 * which triggers cross-city suggestions when no local results exist.
 *
 * Note: We already have category-browsing tests in product-query.spec.js.
 * This file covers ONLY the search-specific behaviour to avoid duplication.
 *
 * Endpoint: GET /api/product/query
 * Required params: store, city, page_number, items_per_page, sort_by
 * Search param:    search=<keyword>   (free text, matched against product names)
 * Optional param:  suggestIfEmpty=true|false
 *
 * Response shape (same as product/query):
 *   {
 *     page_number:   number,
 *     items_per_page: number,
 *     total_pages:   number,
 *     total_count:   number,
 *     count:         number,         // items in THIS page
 *     items:         Product[],
 *     meta_data:     { notifications, server, selected_city, selected_store }
 *   }
 *
 * Authentication: NOT required (public endpoint).
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de busqueda de productos y su consistencia de resultados.
// Validaciones clave:
// 1) Estado y estructura correctos de la respuesta de busqueda.
// 2) Conteos/listados coherentes con el termino consultado.

const ENDPOINT    = '/api/product/query';
const STORE_SLUG  = 'florerias-nuevo-leon';
const CITY_SLUG   = 'monterrey';

// ─── helpers ─────────────────────────────────────────────────────────────────

function buildSearchUrl(keyword, overrides = {}) {
    const params = new URLSearchParams({
        store:          STORE_SLUG,
        city:           CITY_SLUG,
        page_number:    '1',
        items_per_page: '10',
        sort_by:        'recommended',
        suggestIfEmpty: 'false',
        search:         keyword,
        ...overrides,
    });
    return `${ENDPOINT}?${params}`;
}

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe('Product Search API — /api/product/query with search param', () => {

    // ─── PS01 – keyword that returns results ──────────────────────────────────

    test('@api @catalog @search PS01 - search=rosas returns 200 with at least 1 result', async ({ request }) => {
        const res = await request.get(buildSearchUrl('rosas'));
        expect(res.status(), 'Search should return 200').toBe(200);

        const body = await res.json();
        expect(body, 'Response should have "total_count"').toHaveProperty('total_count');
        expect(body, 'Response should have "items"').toHaveProperty('items');
        expect(body.total_count, 'Search "rosas" should return at least 1 result').toBeGreaterThan(0);
        expect(Array.isArray(body.items), 'items should be an array').toBe(true);
        expect(body.items.length, 'items should have at least 1 product').toBeGreaterThan(0);
    });

    // ─── PS02 – pagination fields present ────────────────────────────────────

    test('@api @catalog @search PS02 - search response has all pagination fields', async ({ request }) => {
        const res  = await request.get(buildSearchUrl('rosas'));
        const body = await res.json();

        expect(body, 'Response should have "page_number"').toHaveProperty('page_number');
        expect(body, 'Response should have "items_per_page"').toHaveProperty('items_per_page');
        expect(body, 'Response should have "total_pages"').toHaveProperty('total_pages');
        expect(body, 'Response should have "total_count"').toHaveProperty('total_count');
        expect(body, 'Response should have "count"').toHaveProperty('count');

        expect(body.page_number, 'page_number should be 1').toBe(1);
        expect(body.total_pages, 'total_pages should be >= 1').toBeGreaterThanOrEqual(1);

        // NOTE: In search mode "count" reflects total_count (all matching results),
        // NOT the number of items on the current page. This differs from the
        // category-browsing behaviour of the same endpoint.
        expect(body.count, 'count should equal total_count in search mode').toBe(body.total_count);

        // items on the page must not exceed total_count
        expect(body.items.length, 'items.length should be <= total_count').toBeLessThanOrEqual(body.total_count);
    });

    // ─── PS03 – each result item has core product fields ─────────────────────

    test('@api @catalog @search PS03 - each search result item has id, name, sku, price and currency', async ({ request }) => {
        const res  = await request.get(buildSearchUrl('rosas'));
        const body = await res.json();

        for (const item of body.items) {
            expect(item, 'Item should have "id"').toHaveProperty('id');
            expect(item, 'Item should have "name"').toHaveProperty('name');
            expect(item, 'Item should have "sku"').toHaveProperty('sku');
            expect(item, 'Item should have "price"').toHaveProperty('price');
            expect(item, 'Item should have "currency"').toHaveProperty('currency');

            expect(typeof item.id, 'id should be a number').toBe('number');
            expect(typeof item.name, 'name should be a string').toBe('string');
            expect(item.name.length, 'name should not be empty').toBeGreaterThan(0);
            expect(typeof item.price, 'price should be a number').toBe('number');
            expect(item.price, 'price should be > 0').toBeGreaterThan(0);
            expect(item.currency, 'currency should be "MXN"').toBe('MXN');
        }
    });

    // ─── PS04 – no-match keyword returns empty results ────────────────────────

    test('@api @catalog @search PS04 - search with no-match keyword returns 200 with count=0 and empty items', async ({ request }) => {
        const res = await request.get(buildSearchUrl('XYZABCDEFNOEXISTE999'));
        expect(res.status(), 'No-match search should return 200').toBe(200);

        const body = await res.json();
        expect(body.total_count, 'total_count should be 0 for a no-match search').toBe(0);
        expect(body.count, 'count should be 0 for a no-match search').toBe(0);
        expect(body.items.length, 'items should be empty for a no-match search').toBe(0);
        expect(body.total_pages, 'total_pages should be 0 for a no-match search').toBe(0);
    });

    // ─── PS05 – meta_data present on empty result ─────────────────────────────

    test('@api @catalog @search PS05 - meta_data is present even when search returns no results', async ({ request }) => {
        const res  = await request.get(buildSearchUrl('XYZABCDEFNOEXISTE999'));
        const body = await res.json();

        expect(body, 'Response should have "meta_data"').toHaveProperty('meta_data');
        expect(body.meta_data, 'meta_data should have "selected_city"').toHaveProperty('selected_city');
        expect(body.meta_data, 'meta_data should have "selected_store"').toHaveProperty('selected_store');

        const city  = body.meta_data.selected_city;
        const store = body.meta_data.selected_store;

        expect(typeof city.city_id, 'selected_city.city_id should be a number').toBe('number');
        expect(typeof store.id, 'selected_store.id should be a number').toBe('number');
    });

    // ─── PS06 – search is case-insensitive ────────────────────────────────────

    test('@api @catalog @search PS06 - search is case-insensitive (ROSAS vs rosas return the same count)', async ({ request }) => {
        const [resLower, resUpper] = await Promise.all([
            request.get(buildSearchUrl('rosas')),
            request.get(buildSearchUrl('ROSAS')),
        ]);
        const lower = await resLower.json();
        const upper = await resUpper.json();

        expect(
            lower.total_count,
            'total_count should be the same for "rosas" and "ROSAS"'
        ).toBe(upper.total_count);
    });

    // ─── PS07 – items_per_page respected on search results ───────────────────

    test('@api @catalog @search PS07 - search results are paginated and items on a page are <= total_count', async ({ request }) => {
        // NOTE: the search endpoint enforces a minimum page size of 10, regardless
        // of the items_per_page param — behaviour confirmed by API inspection.
        // We validate that items.length is consistent with pagination expectations.
        const res  = await request.get(buildSearchUrl('rosas'));
        const body = await res.json();

        // items on the page must never exceed total_count
        expect(
            body.items.length,
            'items on the page should be <= total_count'
        ).toBeLessThanOrEqual(body.total_count);

        // total_pages must be a ceiling division of total_count by effective page size
        if (body.items.length > 0) {
            const effectivePageSize = body.items.length;
            const expectedPages = Math.ceil(body.total_count / effectivePageSize);
            expect(
                body.total_pages,
                'total_pages should equal ceil(total_count / page_size)'
            ).toBe(expectedPages);
        }
    });

    // ─── PS08 – missing store/city returns 4xx ────────────────────────────────

    test('@api @catalog @search PS08 - search without store and city returns 4xx', async ({ request }) => {
        const res = await request.get(`${ENDPOINT}?search=rosas&page_number=1&items_per_page=10&sort_by=recommended`);
        expect(
            res.status(),
            'Request without store/city should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
        expect(res.status()).toBeLessThan(500);
    });

});
