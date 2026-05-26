/**
 * Customer Profile Phone Number API — GET /api/customer/profile/phone-number
 *
 * Returns the phone number registered on the authenticated user's profile,
 * together with the full lada (country dial code) object for that number.
 * Used in the profile edit form to pre-fill the phone field.
 *
 * Response shape:
 *   {
 *     phone_number: string,   // local phone digits, e.g. "8151781024"
 *     lada: {
 *       lada:          string,  // dial code, e.g. "+52"
 *       abbreviation:  string,  // ISO 3166-1 alpha-2, e.g. "MX"
 *       country:       string,  // country name in Spanish
 *       number_length: number,  // expected local number digit count
 *       image: { type: "url", content: string, text: string }
 *     }
 *   }
 *
 * Authentication: REQUIRED — returns 500 without an active session.
 * No meta_data wrapper — response is the phone object directly.
 *
 * All tests share a single login via beforeAll.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del perfil de cliente enfocado en telefono/contacto.
// Validaciones clave:
// 1) Presencia de campos de telefono y datos de perfil relevantes.
// 2) Formato y consistencia de valores retornados por el endpoint.
const { LoginPage }    = require('../../../pages/login.page');

const ENDPOINT = '/api/customer/profile/phone-number';

let sharedContext = null;
let sharedPage    = null;
let phoneBody     = null;

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe.serial('Customer Profile Phone API — /api/customer/profile/phone-number', () => {

    test.beforeAll(async ({ browser }) => {
        const email    = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        sharedContext = await browser.newContext();
        sharedPage    = await sharedContext.newPage();

        const loginPage = new LoginPage(sharedPage);
        await loginPage.login(email, password);
        await expect(
            sharedPage.getByTestId('user-menu-activator'),
            'User should be logged in before fetching phone number'
        ).toContainText(/hola/i, { timeout: 15000 });

        const res = await sharedPage.request.get(ENDPOINT);
        expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
        phoneBody = await res.json();
    });

    test.afterAll(async () => {
        await sharedContext?.close();
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for customer profile phone tests'
        );
    });

    // ─── PP01 – top-level structure ───────────────────────────────────────────

    test('@api @clients @profile PP01 - GET returns 200 with phone_number and lada fields', async () => {
        expect(phoneBody, 'Response should have "phone_number"').toHaveProperty('phone_number');
        expect(phoneBody, 'Response should have "lada"').toHaveProperty('lada');
    });

    // ─── PP02 – phone_number format ───────────────────────────────────────────

    test('@api @clients @profile PP02 - phone_number is a non-empty digit string', async () => {
        const { phone_number } = phoneBody;

        expect(typeof phone_number, 'phone_number should be a string').toBe('string');
        expect(phone_number.length, 'phone_number should not be empty').toBeGreaterThan(0);
        // Local phone number digits only (no spaces, dashes or country code prefix)
        expect(
            phone_number,
            'phone_number should contain only digits'
        ).toMatch(/^\d+$/);
    });

    // ─── PP03 – phone_number length matches lada.number_length ───────────────

    test('@api @clients @profile PP03 - phone_number digit count matches lada.number_length', async () => {
        const { phone_number, lada } = phoneBody;

        expect(
            phone_number.length,
            `phone_number length (${phone_number.length}) should equal lada.number_length (${lada.number_length})`
        ).toBe(lada.number_length);
    });

    // ─── PP04 – lada object shape ─────────────────────────────────────────────

    test('@api @clients @profile PP04 - lada has lada code, abbreviation, country, number_length and image', async () => {
        const { lada } = phoneBody;

        expect(lada, 'lada should have "lada"').toHaveProperty('lada');
        expect(lada, 'lada should have "abbreviation"').toHaveProperty('abbreviation');
        expect(lada, 'lada should have "country"').toHaveProperty('country');
        expect(lada, 'lada should have "number_length"').toHaveProperty('number_length');
        expect(lada, 'lada should have "image"').toHaveProperty('image');
    });

    // ─── PP05 – lada code format ──────────────────────────────────────────────

    test('@api @clients @profile PP05 - lada.lada matches international dial-code format (+digits)', async () => {
        expect(
            phoneBody.lada.lada,
            `lada code "${phoneBody.lada.lada}" should match +<digits>`
        ).toMatch(/^\+\d+$/);
    });

    // ─── PP06 – abbreviation format ───────────────────────────────────────────

    test('@api @clients @profile PP06 - lada.abbreviation is a 2-letter uppercase ISO country code', async () => {
        expect(
            phoneBody.lada.abbreviation,
            `abbreviation "${phoneBody.lada.abbreviation}" should be 2 uppercase letters`
        ).toMatch(/^[A-Z]{2}$/);
    });

    // ─── PP07 – image URL ─────────────────────────────────────────────────────

    test('@api @clients @profile PP07 - lada.image has type "url" and a valid flagcdn.com content URL', async () => {
        const { image } = phoneBody.lada;

        expect(image, 'image should have "type"').toHaveProperty('type');
        expect(image, 'image should have "content"').toHaveProperty('content');
        expect(image.type, 'image.type should be "url"').toBe('url');
        expect(
            image.content,
            'image.content should be a valid https URL'
        ).toMatch(/^https:\/\//);
    });

    // ─── PP08 – anonymous access ──────────────────────────────────────────────

    test('@api @clients @profile PP08 - anonymous GET returns 4xx or 5xx (endpoint requires auth)', async ({ request }) => {
        const res = await request.get(ENDPOINT);
        expect(
            res.status(),
            'Anonymous GET to customer/profile/phone-number should return an error'
        ).not.toBe(200);
    });

});
