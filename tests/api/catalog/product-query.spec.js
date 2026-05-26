/**
 * Product Query API - GET /api/product/query
 *
 * Fetches the product catalog for a given city + store combination.
 * Supports pagination, category filtering and sorting.
 *
 * Key query params:
 *   store          — store slug (e.g. "florerias-nuevo-leon")
 *   city           — city slug  (e.g. "monterrey")
 *   category       — category slug (e.g. "mas-vendidos")
 *   page_number    — 1-based page index (default 1)
 *   items_per_page — number of items per page (default 60)
 *   sort_by        — sort order: "recommended" | "price_asc" | "price_desc"
 *   search         — free-text search term (optional)
 *
 * Response shape:
 *   { page_number, items_per_page, total_pages, total_count, count, items: [...products] }
 *
 * Each product:
 *   { id, name, sku, price, currency, discount, is_customizable, is_combo,
 *     pictures: { count, items }, stickers, product_options, can_add_from_catalog }
 *
 * Does NOT require authentication — works with anonymous sessions.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de consulta de productos con distintos parametros.
// Validaciones clave:
// 1) Respuesta coherente para filtros/querys validos.
// 2) Estructura y metadatos de resultados consistentes con el contrato.

const ENDPOINT = '/api/product/query';
const STORE = 'florerias-nuevo-leon';
const CITY  = 'monterrey';
const CATEGORY = 'mas-vendidos';

function buildUrl(overrides = {}) {
    const params = new URLSearchParams({
        store: STORE,
        city: CITY,
        category: CATEGORY,
        page_number: '1',
        items_per_page: '10',
        sort_by: 'recommended',
        suggestIfEmpty: 'false',
        ...overrides,
    });
    return `${ENDPOINT}?${params}`;
}

async function queryProducts(request, overrides = {}) {
    const res = await request.get(buildUrl(overrides));
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return res.json();
}

test.describe('Product Query API - /api/product/query', () => {

    test('@api @catalog PQ01 - GET returns 200 with expected pagination structure', async ({ request }) => {
        const body = await queryProducts(request);

        expect(body, 'Response should have "page_number"').toHaveProperty('page_number');
        expect(body, 'Response should have "items_per_page"').toHaveProperty('items_per_page');
        expect(body, 'Response should have "total_pages"').toHaveProperty('total_pages');
        expect(body, 'Response should have "total_count"').toHaveProperty('total_count');
        expect(body, 'Response should have "count"').toHaveProperty('count');
        expect(body, 'Response should have "items"').toHaveProperty('items');

        expect(typeof body.page_number, 'page_number should be a number').toBe('number');
        expect(typeof body.total_pages, 'total_pages should be a number').toBe('number');
        expect(typeof body.total_count, 'total_count should be a number').toBe('number');
        expect(Array.isArray(body.items), 'items should be an array').toBe(true);
    });

    test('@api @catalog PQ02 - items array length matches items_per_page (or remaining count)', async ({ request }) => {
        const body = await queryProducts(request, { items_per_page: '5' });

        expect(body.items.length, 'items.length should be <= items_per_page').toBeLessThanOrEqual(5);
        expect(body.items.length, 'items array should not be empty').toBeGreaterThan(0);
    });

    test('@api @catalog PQ03 - total_count is positive and total_pages is consistent', async ({ request }) => {
        const body = await queryProducts(request);

        expect(body.total_count, 'total_count should be > 0').toBeGreaterThan(0);
        expect(body.total_pages, 'total_pages should be >= 1').toBeGreaterThanOrEqual(1);

        const expectedPages = Math.ceil(body.total_count / body.items_per_page);
        expect(body.total_pages, 'total_pages should equal ceil(total_count / items_per_page)').toBe(expectedPages);
    });

    test('@api @catalog PQ04 - each product has required fields with correct types', async ({ request }) => {
        const body = await queryProducts(request, { items_per_page: '5' });

        for (const product of body.items) {
            expect(product, 'Product should have "id"').toHaveProperty('id');
            expect(product, 'Product should have "name"').toHaveProperty('name');
            expect(product, 'Product should have "sku"').toHaveProperty('sku');
            expect(product, 'Product should have "price"').toHaveProperty('price');
            expect(product, 'Product should have "currency"').toHaveProperty('currency');
            expect(product, 'Product should have "discount"').toHaveProperty('discount');
            expect(product, 'Product should have "pictures"').toHaveProperty('pictures');
            expect(product, 'Product should have "can_add_from_catalog"').toHaveProperty('can_add_from_catalog');

            expect(typeof product.id, 'id should be a number').toBe('number');
            expect(product.id, 'id should be > 0').toBeGreaterThan(0);
            expect(typeof product.name, 'name should be a string').toBe('string');
            expect(product.name.length, 'name should not be empty').toBeGreaterThan(0);
            expect(typeof product.sku, 'sku should be a string').toBe('string');
            expect(typeof product.currency, 'currency should be a string').toBe('string');
            expect(typeof product.can_add_from_catalog, 'can_add_from_catalog should be a boolean').toBe('boolean');
        }
    });

    test('@api @catalog PQ05 - product price > 0, discount >= 0 and currency is MXN', async ({ request }) => {
        const body = await queryProducts(request, { items_per_page: '5' });

        for (const product of body.items) {
            expect(product.price, `"${product.name}" price should be > 0`).toBeGreaterThan(0);
            expect(product.discount, `"${product.name}" discount should be >= 0`).toBeGreaterThanOrEqual(0);
            expect(product.currency, `"${product.name}" currency should be "MXN"`).toBe('MXN');
        }
    });

    test('@api @catalog PQ06 - each product has at least one picture with valid image content', async ({ request }) => {
        const body = await queryProducts(request, { items_per_page: '5' });

        for (const product of body.items) {
            const pics = product.pictures;
            expect(pics.count, `"${product.name}" pictures.count should be >= 1`).toBeGreaterThanOrEqual(1);
            expect(pics.items.length, `"${product.name}" pictures items.length should match count`).toBe(pics.count);

            const mainPic = pics.items[0];
            expect(mainPic, 'First picture should have "image"').toHaveProperty('image');
            expect(typeof mainPic.image.content, 'image.content should be a string').toBe('string');
            expect(mainPic.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
        }
    });

    test('@api @catalog PQ07 - page 2 returns a different set of products from page 1', async ({ request }) => {
        const page1 = await queryProducts(request, { page_number: '1', items_per_page: '5' });
        const page2 = await queryProducts(request, { page_number: '2', items_per_page: '5' });

        // Only meaningful if there are enough products to fill 2 pages
        if (page1.total_pages < 2) {
            console.log('⏭️ Skipping page comparison — only 1 page of results');
            return;
        }

        const page1Ids = new Set(page1.items.map(p => p.id));
        const overlap = page2.items.filter(p => page1Ids.has(p.id));
        expect(overlap.length, 'Page 2 should not contain products from page 1').toBe(0);
    });

    test('@api @catalog PQ08 - without store/city params returns 422', async ({ request }) => {
        const res = await request.get(ENDPOINT);
        expect(
            res.status(),
            'GET without store/city params should return 422'
        ).toBe(422);
    });

});
