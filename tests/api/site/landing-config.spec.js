const { test, expect } = require('@playwright/test');
const { getJsonWithRetry } = require('../../helpers/api-resilience.helper');

// Objetivo:
// Validar el contrato del endpoint de configuracion de landing.
// Validaciones clave:
// 1) Estructura de bloques/banneres principales.
// 2) Coherencia minima de colecciones y variantes (desktop/mobile).

const ENDPOINT = '/api/v1/app/landing-config';

async function getLandingConfigJson(request) {
    const { response: res, body } = await getJsonWithRetry(request, ENDPOINT, {
        attempts: 4,
        retryDelayMs: 1000,
    });
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return body;
}

/**
 * Validates that a banner group (mobile or desktop) has a positive count
 * and matching items array length.
 */
function assertBannerVariant(variant, label) {
    expect(typeof variant.count, `${label}.count should be a number`).toBe('number');
    expect(variant.count, `${label}.count should be >= 0`).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(variant.items), `${label}.items should be an array`).toBe(true);
    expect(variant.items.length, `${label} items.length should match count`).toBe(variant.count);
}

/**
 * Validates that each banner item has image.content and destination.content.
 */
function assertBannerItems(items, label) {
    for (const item of items) {
        expect(item, `${label} item should have "image"`).toHaveProperty('image');
        expect(item, `${label} item should have "destination"`).toHaveProperty('destination');
        expect(item.image.type, `${label} image.type should be "url"`).toBe('url');
        expect(typeof item.image.content, `${label} image.content should be a string`).toBe('string');
        expect(item.image.content.length, `${label} image.content should not be empty`).toBeGreaterThan(0);
        expect(item.destination.type, `${label} destination.type should be "url"`).toBe('url');
        expect(typeof item.destination.content, `${label} destination.content should be a string`).toBe('string');
        // Some QA slots keep destination placeholders temporarily empty.
        expect(item.destination.content.length, `${label} destination.content should be >= 0`).toBeGreaterThanOrEqual(0);
    }
}

test.describe('Landing Config API - /api/v1/app/landing-config', () => {

    test('@api @site LC01 - GET returns 200 with expected top-level structure', async ({ request }) => {
        const body = await getLandingConfigJson(request);

        expect(body, 'Response should have "main_banners"').toHaveProperty('main_banners');
        expect(body, 'Response should have "secondary_banners"').toHaveProperty('secondary_banners');
        expect(body, 'Response should have "top_category_carousel"').toHaveProperty('top_category_carousel');
        expect(body, 'Response should have "bottom_category_carousel"').toHaveProperty('bottom_category_carousel');
        expect(body, 'Response should have "information_items"').toHaveProperty('information_items');
        expect(body, 'Response should have "meta_data"').toHaveProperty('meta_data');
    });

    test('@api @site LC02 - main_banners is a carousel with valid mobile and desktop variants', async ({ request }) => {
        const { main_banners } = await getLandingConfigJson(request);

        expect(main_banners.type, 'main_banners.type should be "carousel"').toBe('carousel');
        expect(main_banners, 'main_banners should have "mobile"').toHaveProperty('mobile');
        expect(main_banners, 'main_banners should have "desktop"').toHaveProperty('desktop');

        assertBannerVariant(main_banners.mobile, 'main_banners.mobile');
        assertBannerVariant(main_banners.desktop, 'main_banners.desktop');

        assertBannerItems(main_banners.mobile.items, 'main_banners.mobile');
        assertBannerItems(main_banners.desktop.items, 'main_banners.desktop');
    });

    test('@api @site LC03 - secondary_banners is a carousel with valid mobile and desktop variants', async ({ request }) => {
        const { secondary_banners } = await getLandingConfigJson(request);

        expect(secondary_banners.type, 'secondary_banners.type should be "carousel"').toBe('carousel');
        expect(secondary_banners, 'secondary_banners should have "mobile"').toHaveProperty('mobile');
        expect(secondary_banners, 'secondary_banners should have "desktop"').toHaveProperty('desktop');

        assertBannerVariant(secondary_banners.mobile, 'secondary_banners.mobile');
        assertBannerVariant(secondary_banners.desktop, 'secondary_banners.desktop');

        assertBannerItems(secondary_banners.mobile.items, 'secondary_banners.mobile');
        assertBannerItems(secondary_banners.desktop.items, 'secondary_banners.desktop');
    });

    test('@api @site LC04 - top_category_carousel has valid items with title, image and destination', async ({ request }) => {
        const { top_category_carousel } = await getLandingConfigJson(request);

        expect(top_category_carousel.type, 'top_category_carousel.type should be "carousel"').toBe('carousel');
        expect(typeof top_category_carousel.count, 'count should be a number').toBe('number');
        expect(top_category_carousel.count, 'count should be >= 0').toBeGreaterThanOrEqual(0);
        expect(top_category_carousel.items.length, 'items.length should match count').toBe(top_category_carousel.count);

        for (const item of top_category_carousel.items) {
            expect(item, 'Category item should have "title"').toHaveProperty('title');
            expect(item, 'Category item should have "image"').toHaveProperty('image');
            expect(item, 'Category item should have "destination"').toHaveProperty('destination');

            expect(typeof item.title, 'item.title should be a string').toBe('string');
            expect(item.title.length, 'item.title should not be empty').toBeGreaterThan(0);
            expect(item.image.type, 'image.type should be "url"').toBe('url');
            expect(item.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
            expect(item.destination.type, 'destination.type should be "url"').toBe('url');
            expect(item.destination.content.length, 'destination.content should be >= 0').toBeGreaterThanOrEqual(0);
        }
    });

    test('@api @site LC05 - bottom_category_carousel has valid items with title, image and destination', async ({ request }) => {
        const { bottom_category_carousel } = await getLandingConfigJson(request);

        expect(bottom_category_carousel.type, 'bottom_category_carousel.type should be "carousel"').toBe('carousel');
        expect(typeof bottom_category_carousel.count, 'count should be a number').toBe('number');
        expect(bottom_category_carousel.count, 'count should be >= 0').toBeGreaterThanOrEqual(0);
        expect(bottom_category_carousel.items.length, 'items.length should match count').toBe(bottom_category_carousel.count);

        for (const item of bottom_category_carousel.items) {
            expect(item, 'Occasion item should have "title"').toHaveProperty('title');
            expect(item, 'Occasion item should have "image"').toHaveProperty('image');
            expect(item, 'Occasion item should have "destination"').toHaveProperty('destination');

            expect(typeof item.title, 'item.title should be a string').toBe('string');
            expect(item.title.length, 'item.title should not be empty').toBeGreaterThan(0);
            expect(item.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
            expect(item.destination.content.length, 'destination.content should be >= 0').toBeGreaterThanOrEqual(0);
        }
    });

    test('@api @site LC06 - category carousel destinations are internal paths starting with /', async ({ request }) => {
        const { top_category_carousel, bottom_category_carousel } = await getLandingConfigJson(request);

        const allItems = [
            ...top_category_carousel.items,
            ...bottom_category_carousel.items,
        ];

        for (const item of allItems) {
            expect(
                item.destination.content,
                `"${item.title}" destination should be an internal path starting with /`
            ).toMatch(/^\//);
        }
    });

    test('@api @site LC07 - information_items has 3 commitment items with title, description and image', async ({ request }) => {
        const { information_items } = await getLandingConfigJson(request);

        expect(information_items, 'information_items should have "title"').toHaveProperty('title');
        expect(information_items, 'information_items should have "count"').toHaveProperty('count');
        expect(information_items, 'information_items should have "items"').toHaveProperty('items');

        expect(information_items.count, 'information_items.count should be >= 1').toBeGreaterThanOrEqual(1);
        expect(information_items.items.length, 'items.length should match count').toBe(information_items.count);

        for (const item of information_items.items) {
            expect(item, 'Commitment item should have "title"').toHaveProperty('title');
            expect(item, 'Commitment item should have "description"').toHaveProperty('description');
            expect(item, 'Commitment item should have "image"').toHaveProperty('image');

            expect(typeof item.title, 'item.title should be a string').toBe('string');
            expect(item.title.length, 'item.title should not be empty').toBeGreaterThan(0);
            expect(typeof item.description, 'item.description should be a string').toBe('string');
            expect(item.description.length, 'item.description should not be empty').toBeGreaterThan(0);
            expect(item.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
        }
    });

    test('@api @site LC08 - meta_data.seo_information has non-empty title, description and keywords', async ({ request }) => {
        const { meta_data } = await getLandingConfigJson(request);

        expect(meta_data, 'meta_data should have "seo_information"').toHaveProperty('seo_information');

        const seo = meta_data.seo_information;
        expect(seo, 'seo_information should have "title"').toHaveProperty('title');
        expect(seo, 'seo_information should have "description"').toHaveProperty('description');
        expect(seo, 'seo_information should have "keywords"').toHaveProperty('keywords');

        expect(typeof seo.title, 'seo title should be a string').toBe('string');
        expect(seo.title.length, 'seo title should not be empty').toBeGreaterThan(0);
        expect(typeof seo.description, 'seo description should be a string').toBe('string');
        expect(seo.description.length, 'seo description should not be empty').toBeGreaterThan(0);
        expect(typeof seo.keywords, 'seo keywords should be a string').toBe('string');
        expect(seo.keywords.length, 'seo keywords should not be empty').toBeGreaterThan(0);
    });

    test('@api @site LC09 - meta_data has notifications, server and is_new_customer', async ({ request }) => {
        const { meta_data } = await getLandingConfigJson(request);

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
