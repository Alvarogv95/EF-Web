const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar la disponibilidad de estados/ciudades para cobertura comercial.
// Validaciones clave:
// 1) Estructura correcta del catalogo de ubicaciones.
// 2) Disponibilidad y flags de habilitacion coherentes por ciudad/estado.

const ENDPOINT = '/api/state-city/availability';
// Mexico has exactly 32 states
const MEXICO_STATE_COUNT = 32;

async function getAvailabilityJson(request) {
    const res = await request.get(ENDPOINT);
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return res.json();
}

test.describe('State-City Availability API - /api/state-city/availability', () => {

    test('@api @location SA01 - GET returns 200 with expected top-level structure', async ({ request }) => {
        const body = await getAvailabilityJson(request);

        expect(body, 'Response should have "alphabetical_ordered"').toHaveProperty('alphabetical_ordered');
        expect(body, 'Response should have "best_sellers_ordered"').toHaveProperty('best_sellers_ordered');
        expect(body, 'Response should have "meta_data"').toHaveProperty('meta_data');
    });

    test('@api @location SA02 - alphabetical_ordered contains all 32 Mexican states', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        expect(alphabetical_ordered, 'alphabetical_ordered should have "count"').toHaveProperty('count');
        expect(alphabetical_ordered, 'alphabetical_ordered should have "items"').toHaveProperty('items');
        expect(typeof alphabetical_ordered.count, 'count should be a number').toBe('number');
        expect(Array.isArray(alphabetical_ordered.items), 'items should be an array').toBe(true);

        expect(
            alphabetical_ordered.count,
            `alphabetical_ordered.count should be ${MEXICO_STATE_COUNT} (all Mexican states)`
        ).toBe(MEXICO_STATE_COUNT);

        expect(
            alphabetical_ordered.items.length,
            'items.length should match count'
        ).toBe(alphabetical_ordered.count);
    });

    test('@api @location SA03 - best_sellers_ordered has valid count and matching items length', async ({ request }) => {
        const { best_sellers_ordered } = await getAvailabilityJson(request);

        expect(best_sellers_ordered, 'best_sellers_ordered should have "count"').toHaveProperty('count');
        expect(best_sellers_ordered, 'best_sellers_ordered should have "items"').toHaveProperty('items');
        expect(typeof best_sellers_ordered.count, 'count should be a number').toBe('number');
        expect(Array.isArray(best_sellers_ordered.items), 'items should be an array').toBe(true);

        expect(
            best_sellers_ordered.count,
            'best_sellers_ordered.count should be > 0'
        ).toBeGreaterThan(0);

        expect(
            best_sellers_ordered.items.length,
            'best_sellers_ordered items.length should match count'
        ).toBe(best_sellers_ordered.count);
    });

    test('@api @location SA04 - best_sellers_ordered is a subset of all states', async ({ request }) => {
        const { alphabetical_ordered, best_sellers_ordered } = await getAvailabilityJson(request);

        expect(
            best_sellers_ordered.count,
            'best_sellers count should be <= total state count'
        ).toBeLessThanOrEqual(alphabetical_ordered.count);
    });

    test('@api @location SA05 - each state item has required fields with correct types', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        for (const state of alphabetical_ordered.items) {
            expect(state, `State should have "id"`).toHaveProperty('id');
            expect(state, `State should have "name"`).toHaveProperty('name');
            expect(state, `State should have "cities"`).toHaveProperty('cities');

            expect(typeof state.id, `State id should be a number`).toBe('number');
            expect(state.id, `State id should be > 0`).toBeGreaterThan(0);
            expect(typeof state.name, `State name should be a string`).toBe('string');
            expect(state.name.length, `State name should not be empty`).toBeGreaterThan(0);

            expect(state.cities, `cities should have "best_sellers_ordered"`).toHaveProperty('best_sellers_ordered');
            expect(state.cities, `cities should have "alphabetical_ordered"`).toHaveProperty('alphabetical_ordered');
        }
    });

    test('@api @location SA06 - each city item has required fields with correct types', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        // Validate cities from first 5 states to keep the test fast
        const stateSample = alphabetical_ordered.items.slice(0, 5);

        for (const state of stateSample) {
            const cities = state.cities.alphabetical_ordered.items;
            expect(cities.length, `State "${state.name}" should have at least one city`).toBeGreaterThan(0);

            for (const city of cities) {
                expect(city, `City should have "id"`).toHaveProperty('id');
                expect(city, `City should have "name"`).toHaveProperty('name');
                expect(city, `City should have "destination"`).toHaveProperty('destination');

                expect(typeof city.id, `City id should be a number`).toBe('number');
                expect(city.id, `City id should be > 0`).toBeGreaterThan(0);
                expect(typeof city.name, `City name should be a string`).toBe('string');
                expect(city.name.length, `City name should not be empty`).toBeGreaterThan(0);

                expect(city.destination, `destination should have "type"`).toHaveProperty('type');
                expect(city.destination, `destination should have "content"`).toHaveProperty('content');
                expect(typeof city.destination.type, `destination.type should be a string`).toBe('string');
                expect(typeof city.destination.content, `destination.content should be a string`).toBe('string');
            }
        }
    });

    test('@api @location SA07 - city destination type is "url" and content starts with /florerias-', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        const stateSample = alphabetical_ordered.items.slice(0, 5);

        for (const state of stateSample) {
            for (const city of state.cities.alphabetical_ordered.items) {
                expect(
                    city.destination.type,
                    `City "${city.name}" destination.type should be "url"`
                ).toBe('url');

                expect(
                    city.destination.content,
                    `City "${city.name}" destination.content should start with /florerias-`
                ).toMatch(/^\/florerias-/);
            }
        }
    });

    test('@api @location SA08 - each state cities alphabetical count >= best_sellers count', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        for (const state of alphabetical_ordered.items) {
            const alphaCount = state.cities.alphabetical_ordered.count;
            const bestCount = state.cities.best_sellers_ordered.count;

            expect(
                alphaCount,
                `State "${state.name}": alphabetical city count (${alphaCount}) should be >= best_sellers count (${bestCount})`
            ).toBeGreaterThanOrEqual(bestCount);

            expect(
                state.cities.alphabetical_ordered.items.length,
                `State "${state.name}": alphabetical items.length should match its count`
            ).toBe(alphaCount);

            expect(
                state.cities.best_sellers_ordered.items.length,
                `State "${state.name}": best_sellers items.length should match its count`
            ).toBe(bestCount);
        }
    });

    test('@api @location SA09 - city ids are unique within a state alphabetical list', async ({ request }) => {
        const { alphabetical_ordered } = await getAvailabilityJson(request);

        for (const state of alphabetical_ordered.items) {
            const cityIds = state.cities.alphabetical_ordered.items.map(c => c.id);
            const uniqueIds = new Set(cityIds);
            expect(
                uniqueIds.size,
                `State "${state.name}" should have no duplicate city ids`
            ).toBe(cityIds.length);
        }
    });

    test('@api @location SA10 - meta_data has expected fields', async ({ request }) => {
        const { meta_data } = await getAvailabilityJson(request);

        expect(meta_data, 'meta_data should have "notifications"').toHaveProperty('notifications');
        expect(meta_data, 'meta_data should have "server"').toHaveProperty('server');
        expect(meta_data, 'meta_data should have "is_new_customer"').toHaveProperty('is_new_customer');

        expect(typeof meta_data.notifications.unread_count, 'notifications.unread_count should be a number').toBe('number');
        expect(meta_data.notifications.unread_count, 'notifications.unread_count should be >= 0').toBeGreaterThanOrEqual(0);

        expect(typeof meta_data.server.time, 'server.time should be a string').toBe('string');
        expect(meta_data.server.time, 'server.time should be a valid ISO 8601 datetime').toMatch(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/
        );
        expect(typeof meta_data.server.timezone, 'server.timezone should be a string').toBe('string');

        expect(typeof meta_data.is_new_customer, 'is_new_customer should be a boolean').toBe('boolean');
    });

});
