/**
 * Product Details API - GET /api/product/details/:sku
 *
 * Returns full product information for a given SKU in the context of a
 * specific city + store. Used by the product detail page.
 *
 * Key query params:
 *   store_slug — store slug  (e.g. "florerias-nuevo-leon")
 *   city_slug  — city slug   (e.g. "monterrey")
 *
 * Response shape:
 *   { id, name, seo, variants, sku, price, discount, currency, is_combo,
 *     available_to_sell, is_customizable, pictures, stickers, store, city, meta_data }
 *
 * seo:      { title, description, keywords, robots, canonical }
 * variants: { count, items: [{ attribute, type, count, items: [{ checked, description, destination }] }] }
 * pictures: { count, items: [{ type, image: { type, content, text } }] }
 * store:    { id, slug, name }
 * city:     { id, slug, name }
 *
 * Does NOT require authentication.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del endpoint de detalle de producto.
// Validaciones clave:
// 1) Respuesta exitosa para SKU/producto valido.
// 2) Campos clave de contenido comercial presentes (nombre, precio, disponibilidad, imagenes).

const ENDPOINT  = '/api/product/details';
const TEST_SKU  = '001'; // "Clásico Amor con 12 Rosas Rojas" — stable QA product
const STORE_SLUG = 'florerias-nuevo-leon';
const CITY_SLUG  = 'monterrey';

async function getProductDetails(request, sku = TEST_SKU) {
    const url = `${ENDPOINT}/${sku}?store_slug=${STORE_SLUG}&city_slug=${CITY_SLUG}`;
    const res = await request.get(url);
    expect(res.status(), `${ENDPOINT}/${sku} should return 200`).toBe(200);
    return res.json();
}

test.describe('Product Details API - /api/product/details/:sku', () => {

    test('@api @catalog @pdp PD01 - GET by SKU returns 200 with expected top-level structure', async ({ request }) => {
        const body = await getProductDetails(request);

        const requiredKeys = ['id', 'name', 'seo', 'sku', 'price', 'discount', 'currency',
            'available_to_sell', 'is_customizable', 'pictures', 'store', 'city', 'meta_data'];

        for (const key of requiredKeys) {
            expect(body, `Response should have "${key}"`).toHaveProperty(key);
        }
    });

    test('@api @catalog @pdp PD02 - id is a positive number and name is a non-empty string', async ({ request }) => {
        const body = await getProductDetails(request);

        expect(typeof body.id, 'id should be a number').toBe('number');
        expect(body.id, 'id should be > 0').toBeGreaterThan(0);
        expect(typeof body.name, 'name should be a string').toBe('string');
        expect(body.name.length, 'name should not be empty').toBeGreaterThan(0);
        expect(body.sku, `sku in response should match requested SKU`).toBe(TEST_SKU);
    });

    test('@api @catalog @pdp PD03 - price > 0, discount >= 0 and currency is MXN', async ({ request }) => {
        const body = await getProductDetails(request);

        expect(body.price, 'price should be > 0').toBeGreaterThan(0);
        expect(body.discount, 'discount should be >= 0').toBeGreaterThanOrEqual(0);
        expect(body.currency, 'currency should be "MXN"').toBe('MXN');
    });

    test('@api @catalog @pdp PD04 - available_to_sell and is_customizable are booleans', async ({ request }) => {
        const body = await getProductDetails(request);

        expect(typeof body.available_to_sell, 'available_to_sell should be a boolean').toBe('boolean');
        expect(typeof body.is_customizable, 'is_customizable should be a boolean').toBe('boolean');
    });

    test('@api @catalog @pdp PD05 - seo has non-empty title, description, keywords and canonical URL', async ({ request }) => {
        const { seo } = await getProductDetails(request);

        expect(seo, 'seo should have "title"').toHaveProperty('title');
        expect(seo, 'seo should have "description"').toHaveProperty('description');
        expect(seo, 'seo should have "keywords"').toHaveProperty('keywords');
        expect(seo, 'seo should have "canonical"').toHaveProperty('canonical');

        expect(typeof seo.title, 'seo.title should be a string').toBe('string');
        expect(seo.title.length, 'seo.title should not be empty').toBeGreaterThan(0);
        expect(typeof seo.canonical, 'seo.canonical should be a string').toBe('string');
        expect(seo.canonical, 'seo.canonical should be an https URL').toMatch(/^https:\/\//);
    });

    test('@api @catalog @pdp PD06 - pictures has at least one image with valid CDN content', async ({ request }) => {
        const { pictures } = await getProductDetails(request);

        expect(pictures, 'pictures should have "count"').toHaveProperty('count');
        expect(pictures, 'pictures should have "items"').toHaveProperty('items');
        expect(pictures.count, 'pictures.count should be >= 1').toBeGreaterThanOrEqual(1);
        expect(pictures.items.length, 'pictures items.length should match count').toBe(pictures.count);

        for (const pic of pictures.items) {
            expect(pic, 'Picture should have "image"').toHaveProperty('image');
            expect(pic, 'Picture should have "type"').toHaveProperty('type');
            expect(pic.image, 'image should have "content"').toHaveProperty('content');
            expect(typeof pic.image.content, 'image.content should be a string').toBe('string');
            expect(pic.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
        }
    });

    test('@api @catalog @pdp PD07 - variants has count and each variant has attribute, type and items', async ({ request }) => {
        const { variants } = await getProductDetails(request);

        expect(variants, 'variants should have "count"').toHaveProperty('count');
        expect(variants, 'variants should have "items"').toHaveProperty('items');
        expect(Array.isArray(variants.items), 'variants.items should be an array').toBe(true);
        expect(variants.items.length, 'variants items.length should match count').toBe(variants.count);

        for (const variant of variants.items) {
            expect(variant, 'Variant should have "attribute"').toHaveProperty('attribute');
            expect(variant, 'Variant should have "type"').toHaveProperty('type');
            expect(variant, 'Variant should have "count"').toHaveProperty('count');
            expect(variant, 'Variant should have "items"').toHaveProperty('items');
            expect(typeof variant.attribute, 'attribute should be a string').toBe('string');
            expect(variant.items.length, 'Variant items.length should match count').toBe(variant.count);

            for (const option of variant.items) {
                expect(option, 'Option should have "checked"').toHaveProperty('checked');
                expect(option, 'Option should have "description"').toHaveProperty('description');
                expect(option, 'Option should have "destination"').toHaveProperty('destination');
                expect(typeof option.checked, 'checked should be a boolean').toBe('boolean');
                expect(option.destination.content, 'destination.content should be a string').toBeTruthy();
            }
        }
    });

    test('@api @catalog @pdp PD08 - store and city reflect the requested context', async ({ request }) => {
        const { store, city } = await getProductDetails(request);

        // store: { id: number, name: string }
        expect(store, 'store should have "id"').toHaveProperty('id');
        expect(store, 'store should have "name"').toHaveProperty('name');
        expect(typeof store.id, 'store.id should be a number').toBe('number');
        expect(store.id, 'store.id should be > 0').toBeGreaterThan(0);
        expect(typeof store.name, 'store.name should be a string').toBe('string');
        expect(store.name.length, 'store.name should not be empty').toBeGreaterThan(0);

        // city: { id: number, name: string }
        expect(city, 'city should have "id"').toHaveProperty('id');
        expect(city, 'city should have "name"').toHaveProperty('name');
        expect(typeof city.id, 'city.id should be a number').toBe('number');
        expect(city.id, 'city.id should be > 0').toBeGreaterThan(0);
        expect(typeof city.name, 'city.name should be a string').toBe('string');
        expect(city.name.length, 'city.name should not be empty').toBeGreaterThan(0);
    });

    test('@api @catalog @pdp PD09 - GET with unknown SKU returns 4xx', async ({ request }) => {
        const url = `${ENDPOINT}/INVALID-SKU-999999?store_slug=${STORE_SLUG}&city_slug=${CITY_SLUG}`;
        const res = await request.get(url);
        expect(
            res.status(),
            'GET with invalid SKU should return a 4xx error'
        ).toBeGreaterThanOrEqual(400);
        expect(res.status()).toBeLessThan(500);
    });

});
