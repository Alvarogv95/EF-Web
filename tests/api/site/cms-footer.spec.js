const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del endpoint CMS Footer.
// Validaciones clave:
// 1) Estructura top-level y secciones de navegacion esperadas.
// 2) Integridad de contact_us, payment_methods y metadatos del footer.

const ENDPOINT = '/api/cms/footer';

async function getFooterJson(request) {
    const res = await request.get(ENDPOINT);
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return res.json();
}

test.describe('CMS Footer API - /api/cms/footer', () => {

    test('@api @site @footer CF01 - GET returns 200 with expected top-level structure', async ({ request }) => {
        const body = await getFooterJson(request);

        expect(body, 'Response should have "sections"').toHaveProperty('sections');
        expect(body, 'Response should have "contact_us"').toHaveProperty('contact_us');
        expect(body, 'Response should have "payment_methods"').toHaveProperty('payment_methods');
        expect(body, 'Response should have "meta_data"').toHaveProperty('meta_data');

        expect(Array.isArray(body.sections), '"sections" should be an array').toBe(true);
    });

    test('@api @site @footer CF02 - sections contains exactly 3 navigation sections', async ({ request }) => {
        const { sections } = await getFooterJson(request);

        expect(sections.length, 'Footer should have exactly 3 sections').toBe(3);
    });

    test('@api @site @footer CF03 - each section has title, count and items with matching length', async ({ request }) => {
        const { sections } = await getFooterJson(request);

        for (const section of sections) {
            expect(section, 'Section should have "title"').toHaveProperty('title');
            expect(section, 'Section should have "count"').toHaveProperty('count');
            expect(section, 'Section should have "items"').toHaveProperty('items');

            expect(typeof section.title, `"${section.title}" title should be a string`).toBe('string');
            expect(section.title.length, 'Section title should not be empty').toBeGreaterThan(0);
            expect(typeof section.count, 'Section count should be a number').toBe('number');
            expect(section.count, 'Section count should be > 0').toBeGreaterThan(0);
            expect(Array.isArray(section.items), 'Section items should be an array').toBe(true);

            expect(
                section.items.length,
                `Section "${section.title}": items.length should match count`
            ).toBe(section.count);
        }
    });

    test('@api @site @footer CF04 - each section item has title and valid destination', async ({ request }) => {
        const { sections } = await getFooterJson(request);

        for (const section of sections) {
            for (const item of section.items) {
                expect(item, `Item in "${section.title}" should have "title"`).toHaveProperty('title');
                expect(item, `Item in "${section.title}" should have "destination"`).toHaveProperty('destination');

                expect(typeof item.title, 'Item title should be a string').toBe('string');
                expect(item.title.length, 'Item title should not be empty').toBeGreaterThan(0);

                expect(item.destination, 'destination should have "type"').toHaveProperty('type');
                expect(item.destination, 'destination should have "content"').toHaveProperty('content');
                expect(item.destination.type, 'destination.type should be "url"').toBe('url');
                expect(typeof item.destination.content, 'destination.content should be a string').toBe('string');
                expect(item.destination.content.length, 'destination.content should not be empty').toBeGreaterThan(0);
            }
        }
    });

    test('@api @site @footer CF05 - contact_us has valid count, items and each item has image + destination', async ({ request }) => {
        const { contact_us } = await getFooterJson(request);

        expect(contact_us, 'contact_us should have "title"').toHaveProperty('title');
        expect(contact_us, 'contact_us should have "count"').toHaveProperty('count');
        expect(contact_us, 'contact_us should have "items"').toHaveProperty('items');

        expect(typeof contact_us.count, 'contact_us.count should be a number').toBe('number');
        expect(contact_us.count, 'contact_us.count should be > 0').toBeGreaterThan(0);
        expect(contact_us.items.length, 'contact_us items.length should match count').toBe(contact_us.count);

        for (const item of contact_us.items) {
            expect(item, 'contact_us item should have "image"').toHaveProperty('image');
            expect(item, 'contact_us item should have "destination"').toHaveProperty('destination');

            expect(item.image, 'image should have "type"').toHaveProperty('type');
            expect(item.image, 'image should have "content"').toHaveProperty('content');
            expect(item.image.type, 'image.type should be "url"').toBe('url');
            expect(typeof item.image.content, 'image.content should be a string').toBe('string');
            expect(item.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);

            expect(item.destination.type, 'destination.type should be "url"').toBe('url');
            expect(typeof item.destination.content, 'destination.content should be a string').toBe('string');
            expect(item.destination.content.length, 'destination.content should not be empty').toBeGreaterThan(0);
        }
    });

    test('@api @site @footer CF06 - payment_methods has valid count, items and each item has image', async ({ request }) => {
        const { payment_methods } = await getFooterJson(request);

        expect(payment_methods, 'payment_methods should have "title"').toHaveProperty('title');
        expect(payment_methods, 'payment_methods should have "count"').toHaveProperty('count');
        expect(payment_methods, 'payment_methods should have "items"').toHaveProperty('items');

        expect(typeof payment_methods.count, 'payment_methods.count should be a number').toBe('number');
        expect(payment_methods.count, 'payment_methods.count should be > 0').toBeGreaterThan(0);
        expect(payment_methods.items.length, 'payment_methods items.length should match count').toBe(payment_methods.count);

        for (const item of payment_methods.items) {
            expect(item, 'payment_methods item should have "image"').toHaveProperty('image');
            expect(item.image, 'image should have "type"').toHaveProperty('type');
            expect(item.image, 'image should have "content"').toHaveProperty('content');
            expect(item.image.type, 'image.type should be "url"').toBe('url');
            expect(typeof item.image.content, 'image.content should be a string').toBe('string');
            expect(item.image.content.length, 'image.content (CDN URL) should not be empty').toBeGreaterThan(0);
        }
    });

    test('@api @site @footer CF07 - all image content values point to the CDN domain', async ({ request }) => {
        const { contact_us, payment_methods } = await getFooterJson(request);

        const allImageUrls = [
            ...contact_us.items.map(i => i.image.content),
            ...payment_methods.items.map(i => i.image.content),
        ];

        for (const url of allImageUrls) {
            expect(url, `Image URL "${url}" should come from the CDN`).toMatch(
                /^https:\/\/d1ojcbkdb9gxnh\.cloudfront\.net\//
            );
        }
    });

    test('@api @site @footer CF08 - meta_data has notifications, server and is_new_customer', async ({ request }) => {
        const { meta_data } = await getFooterJson(request);

        expect(meta_data, 'meta_data should have "notifications"').toHaveProperty('notifications');
        expect(meta_data, 'meta_data should have "server"').toHaveProperty('server');
        expect(meta_data, 'meta_data should have "is_new_customer"').toHaveProperty('is_new_customer');

        expect(
            typeof meta_data.notifications.unread_count,
            'notifications.unread_count should be a number'
        ).toBe('number');
        expect(
            meta_data.notifications.unread_count,
            'notifications.unread_count should be >= 0'
        ).toBeGreaterThanOrEqual(0);

        expect(typeof meta_data.server.time, 'server.time should be a string').toBe('string');
        expect(meta_data.server.time, 'server.time should match ISO 8601 format').toMatch(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
        );

        expect(typeof meta_data.is_new_customer, 'is_new_customer should be a boolean').toBe('boolean');
    });

});
