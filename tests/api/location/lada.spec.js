/**
 * Lada (Phone Country Codes) API — GET /api/lada
 *
 * Returns the full catalog of international phone dial codes used in the
 * checkout and profile forms for the phone number selector.
 * This endpoint is completely public — no authentication required.
 *
 * Response shape: Array of country entries (no wrapper object)
 *   [{
 *     lada:          string,  // international dial code, e.g. "+52", "+1"
 *     abbreviation:  string,  // ISO 3166-1 alpha-2 country code, e.g. "MX"
 *     country:       string,  // country name in Spanish
 *     number_length: number,  // expected digit count for a local phone number
 *     image: {
 *       type:    "url",
 *       content: string,     // flag image URL from flagcdn.com
 *       text:    string
 *     }
 *   }]
 *
 * Authentication: NOT required (public endpoint).
 * QA environment returns 245 country entries.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el endpoint de LADA/telefonia por ubicacion.
// Validaciones clave:
// 1) Respuesta exitosa y estructura esperada.
// 2) Codigos LADA coherentes con estado/ciudad solicitados.

const ENDPOINT = '/api/lada';

let ladaBody = null;

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe.serial('Lada API — /api/lada', () => {

    test.beforeAll(async ({ request }) => {
        const res = await request.get(ENDPOINT);
        expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
        ladaBody = await res.json();
    });

    // ─── LA01 – top-level structure ───────────────────────────────────────────

    test('@api @location LA01 - GET returns 200 with a non-empty array', async () => {
        expect(Array.isArray(ladaBody), 'Response should be an array').toBe(true);
        expect(ladaBody.length, 'Array should not be empty').toBeGreaterThan(0);
    });

    // ─── LA02 – total entry count ─────────────────────────────────────────────

    test('@api @location LA02 - catalog contains at least 200 country entries', async () => {
        // QA environment returns 245 entries; asserting a safe lower bound
        // so the test does not break if a new country is added
        expect(
            ladaBody.length,
            'Lada catalog should cover at least 200 countries'
        ).toBeGreaterThanOrEqual(200);
    });

    // ─── LA03 – required fields on every entry ────────────────────────────────

    test('@api @location LA03 - every entry has lada, abbreviation, country, number_length and image', async () => {
        for (const entry of ladaBody) {
            expect(entry, 'Entry should have "lada"').toHaveProperty('lada');
            expect(entry, 'Entry should have "abbreviation"').toHaveProperty('abbreviation');
            expect(entry, 'Entry should have "country"').toHaveProperty('country');
            expect(entry, 'Entry should have "number_length"').toHaveProperty('number_length');
            expect(entry, 'Entry should have "image"').toHaveProperty('image');
        }
    });

    // ─── LA04 – lada format ───────────────────────────────────────────────────

    test('@api @location LA04 - every lada value matches international dial-code format (+digits)', async () => {
        for (const entry of ladaBody) {
            expect(
                entry.lada,
                `lada "${entry.lada}" (${entry.abbreviation}) should match +<digits>`
            ).toMatch(/^\+\d+$/);
        }
    });

    // ─── LA05 – abbreviation format ───────────────────────────────────────────

    test('@api @location LA05 - every abbreviation is a 2-letter uppercase ISO country code', async () => {
        for (const entry of ladaBody) {
            expect(
                entry.abbreviation,
                `abbreviation "${entry.abbreviation}" should be 2 uppercase letters`
            ).toMatch(/^[A-Z]{2}$/);
        }
    });

    // ─── LA06 – number_length ─────────────────────────────────────────────────

    test('@api @location LA06 - number_length is a positive integer on every entry', async () => {
        for (const entry of ladaBody) {
            expect(
                typeof entry.number_length,
                `number_length for ${entry.abbreviation} should be a number`
            ).toBe('number');
            expect(
                Number.isInteger(entry.number_length),
                `number_length for ${entry.abbreviation} should be an integer`
            ).toBe(true);
            expect(
                entry.number_length,
                `number_length for ${entry.abbreviation} should be > 0`
            ).toBeGreaterThan(0);
        }
    });

    // ─── LA07 – image shape ───────────────────────────────────────────────────

    test('@api @location LA07 - every image has type "url" and a valid flagcdn.com content URL', async () => {
        for (const entry of ladaBody) {
            const { image } = entry;
            expect(image, 'image should have "type"').toHaveProperty('type');
            expect(image, 'image should have "content"').toHaveProperty('content');
            expect(image.type, 'image.type should be "url"').toBe('url');
            expect(
                image.content,
                `image.content for ${entry.abbreviation} should be a flagcdn.com URL`
            ).toMatch(/^https:\/\/flagcdn\.com\//);
        }
    });

    // ─── LA08 – Mexico entry exists ───────────────────────────────────────────

    test('@api @location LA08 - Mexico (+52 / MX) is present in the catalog', async () => {
        const mexico = ladaBody.find(e => e.abbreviation === 'MX');
        expect(mexico, 'Mexico should be in the catalog').toBeDefined();
        expect(mexico.lada, 'Mexico dial code should be +52').toBe('+52');
        expect(
            mexico.image.content,
            'Mexico flag URL should contain "mx"'
        ).toMatch(/\/mx\./i);
    });

    // ─── LA09 – unique abbreviations ─────────────────────────────────────────

    test('@api @location LA09 - all abbreviation values are unique', async () => {
        const abbreviations = ladaBody.map(e => e.abbreviation);
        const unique = new Set(abbreviations);
        expect(
            unique.size,
            'Every abbreviation should be unique across the catalog'
        ).toBe(abbreviations.length);
    });

    // ─── LA10 – country names are non-empty strings ───────────────────────────

    test('@api @location LA10 - every country name is a non-empty string', async () => {
        for (const entry of ladaBody) {
            expect(
                typeof entry.country,
                `country for ${entry.abbreviation} should be a string`
            ).toBe('string');
            expect(
                entry.country.length,
                `country for ${entry.abbreviation} should not be empty`
            ).toBeGreaterThan(0);
        }
    });

});
