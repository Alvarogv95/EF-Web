/**
 * Checkout Payment Method API — GET /api/checkout/payment-method
 *
 * Returns the full payment configuration for the checkout flow:
 *   • installment plan options  (contado, 3 MSI, 6 MSI…)
 *   • flat method catalog       (keyed by method ID)
 *   • available method types    ["credit", "debit", "paypal", "oxxo", "spei", "mercadopago"]
 *   • CyberSource configuration (merchant list + org ID)
 *
 * Response shape:
 *   {
 *     installmentOptions: {
 *       count: number,
 *       items: [{
 *         payments_quantity: number,   // 1 = contado, 3 = 3 MSI, 6 = 6 MSI…
 *         description: string,
 *         total: number,              // cart total in cents-free MXN
 *         currency: "MXN",
 *         payment_methods: {
 *           count: number,
 *           items: [{
 *             id: number,
 *             type: string,           // "credit" | "debit" | "paypal" | "oxxo" | "spei" | "mercadopago"
 *             instructions: string,
 *             jsdata: string,
 *             provider: string,
 *             cybersource: { merchant_id: string, organization_id: string },
 *             image: { type: "url", content: string, text: string },
 *             bank: string
 *           }]
 *         }
 *       }]
 *     },
 *     methods: { [id: string]: { same shape as payment_methods item } },
 *     methodsTypes: string[],
 *     cybersourceConfig: { merchants: string[], orgID: string },
 *     meta_data: { notifications, server, selected_city, selected_store,
 *                  client_channel, client_hashed_id, is_new_customer }
 *   }
 *
 * Authentication: REQUIRED — returns 500 without an active session.
 *
 * Setup: login once + add a product to cart (so the installment totals are
 * non-zero), then call the endpoint once and share the body across all tests.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato del endpoint de metodos de pago en checkout.
// Validaciones clave:
// 1) Disponibilidad de metodos esperados segun contexto de compra.
// 2) Campos clave de cada metodo presentes y con formato valido.
const { LoginPage }    = require('../../../pages/login.page');
const {
    KNOWN_PRODUCT_ID,
    clearProductFromCart,
    resolveCartLocation,
    seedCartWithKnownProduct,
} = require('../../helpers/cart-api.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

const ENDPOINT = '/api/checkout/payment-method';

// Known method types present in QA environment
const KNOWN_METHOD_TYPES = ['credit', 'debit', 'paypal', 'oxxo', 'spei', 'mercadopago'];

let sharedContext = null;
let sharedPage    = null;
let paymentBody   = null;
let cartLocation  = null;
let suiteLock     = null;

// ─── Suite ────────────────────────────────────────────────────────────────────

test.describe.serial('Checkout Payment Method API — /api/checkout/payment-method', () => {

    test.beforeAll(async ({ browser }) => {
        test.setTimeout(90000);

        const email    = process.env.EF_USER;
        const password = process.env.EF_PASS;
        if (!email || !password) return;

        suiteLock = await acquireSuiteLock('cart-authenticated-api');
        sharedContext = await browser.newContext();
        sharedPage    = await sharedContext.newPage();

        // Login
        const loginPage = new LoginPage(sharedPage);
        await loginPage.login(email, password);
        await expect(
            sharedPage.getByTestId('user-menu-activator'),
            'User should be logged in before probing payment methods'
        ).toContainText(/hola/i, { timeout: 15000 });

        // Seed cart through API to avoid slow catalog/UI setup and cross-test flakiness.
        cartLocation = await resolveCartLocation(sharedPage, sharedContext);
        await seedCartWithKnownProduct(sharedPage, cartLocation);

        // Fetch payment methods once — reused across all tests
        const res = await sharedPage.request.get(ENDPOINT);
        expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
        paymentBody = await res.json();
    });

    test.afterAll(async () => {
        if (sharedPage && cartLocation) {
            await clearProductFromCart(sharedPage, { ...cartLocation, productId: KNOWN_PRODUCT_ID }).catch(() => {});
        }
        await sharedContext?.close();
        await releaseSuiteLock(suiteLock);
    });

    test.beforeEach(({ }, testInfo) => {
        testInfo.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'EF_USER and EF_PASS are required for payment method tests'
        );
    });

    // ─── PM01 – top-level structure ──────────────────────────────────────────

    test('@api @checkout @payments PM01 - GET returns 200 with all top-level sections', async () => {
        expect(paymentBody, 'Response should have "installmentOptions"').toHaveProperty('installmentOptions');
        expect(paymentBody, 'Response should have "methods"').toHaveProperty('methods');
        expect(paymentBody, 'Response should have "methodsTypes"').toHaveProperty('methodsTypes');
        expect(paymentBody, 'Response should have "cybersourceConfig"').toHaveProperty('cybersourceConfig');
        expect(paymentBody, 'Response should have "meta_data"').toHaveProperty('meta_data');
    });

    // ─── PM02 – installmentOptions ───────────────────────────────────────────

    test('@api @checkout @payments PM02 - installmentOptions.count matches items array length', async () => {
        const { installmentOptions } = paymentBody;

        expect(typeof installmentOptions.count, 'installmentOptions.count should be a number').toBe('number');
        expect(installmentOptions.count, 'installmentOptions should have at least 1 plan').toBeGreaterThan(0);
        expect(Array.isArray(installmentOptions.items), 'installmentOptions.items should be an array').toBe(true);
        expect(installmentOptions.items.length, 'items.length should equal count').toBe(installmentOptions.count);
    });

    test('@api @checkout @payments PM03 - first installment option is "Pago de contado" (payments_quantity = 1)', async () => {
        const first = paymentBody.installmentOptions.items[0];

        expect(first, 'First option should have payments_quantity').toHaveProperty('payments_quantity');
        expect(first.payments_quantity, '"Pago de contado" should have payments_quantity = 1').toBe(1);
        expect(typeof first.description, 'description should be a string').toBe('string');
        expect(first.description.length, 'description should not be empty').toBeGreaterThan(0);
    });

    test('@api @checkout @payments PM04 - each installment option has required fields with correct types', async () => {
        for (const option of paymentBody.installmentOptions.items) {
            expect(option, 'Option should have payments_quantity').toHaveProperty('payments_quantity');
            expect(option, 'Option should have description').toHaveProperty('description');
            expect(option, 'Option should have total').toHaveProperty('total');
            expect(option, 'Option should have currency').toHaveProperty('currency');
            expect(option, 'Option should have payment_methods').toHaveProperty('payment_methods');

            expect(typeof option.payments_quantity, 'payments_quantity should be a number').toBe('number');
            expect(option.payments_quantity, 'payments_quantity should be > 0').toBeGreaterThan(0);
            expect(typeof option.description, 'description should be a string').toBe('string');
            expect(typeof option.total, 'total should be a number').toBe('number');
            expect(option.total, 'total should be > 0').toBeGreaterThan(0);
            expect(option.currency, 'currency should be "MXN"').toBe('MXN');

            const pm = option.payment_methods;
            expect(typeof pm.count, 'payment_methods.count should be a number').toBe('number');
            expect(pm.count, 'payment_methods should have at least 1 method').toBeGreaterThan(0);
            expect(Array.isArray(pm.items), 'payment_methods.items should be an array').toBe(true);
            expect(pm.items.length, 'payment_methods items.length should equal count').toBe(pm.count);
        }
    });

    // ─── PM05 – per-method item shape ────────────────────────────────────────

    test('@api @checkout @payments PM05 - each payment method item has id, type, image, bank and cybersource', async () => {
        // Collect all method items across all installment options (deduplicated by id)
        const seen = new Set();
        const methodItems = [];
        for (const option of paymentBody.installmentOptions.items) {
            for (const item of option.payment_methods.items) {
                if (!seen.has(item.id)) {
                    seen.add(item.id);
                    methodItems.push(item);
                }
            }
        }
        expect(methodItems.length, 'Should have at least 1 unique method item').toBeGreaterThan(0);

        for (const item of methodItems) {
            expect(item, `Method ${item.id} should have "id"`).toHaveProperty('id');
            expect(item, `Method ${item.id} should have "type"`).toHaveProperty('type');
            expect(item, `Method ${item.id} should have "image"`).toHaveProperty('image');
            expect(item, `Method ${item.id} should have "cybersource"`).toHaveProperty('cybersource');
            expect(item, `Method ${item.id} should have "bank"`).toHaveProperty('bank');

            expect(typeof item.id, 'id should be a number').toBe('number');
            expect(typeof item.type, 'type should be a string').toBe('string');
            expect(KNOWN_METHOD_TYPES, `type "${item.type}" should be a known method type`).toContain(item.type);

            // image
            expect(item.image, 'image should have "type"').toHaveProperty('type');
            expect(item.image, 'image should have "content"').toHaveProperty('content');
            expect(item.image.type, 'image.type should be "url"').toBe('url');
            expect(item.image.content.length, 'image.content should not be empty').toBeGreaterThan(0);
            expect(item.image.content, 'image.content should start with https://').toMatch(/^https:\/\//);

            // cybersource (credit cards have values; PayPal/OXXO/SPEI have empty strings)
            expect(item.cybersource, 'cybersource should have "merchant_id"').toHaveProperty('merchant_id');
            expect(item.cybersource, 'cybersource should have "organization_id"').toHaveProperty('organization_id');
        }
    });

    // ─── PM06 – methods flat catalog ─────────────────────────────────────────

    test('@api @checkout @payments PM06 - methods flat catalog has numeric keys and valid method objects', async () => {
        const { methods } = paymentBody;

        expect(typeof methods, 'methods should be an object').toBe('object');
        const methodIds = Object.keys(methods);
        expect(methodIds.length, 'methods catalog should have at least 1 entry').toBeGreaterThan(0);

        for (const key of methodIds) {
            expect(Number.isInteger(Number(key)), `Key "${key}" should be a numeric string`).toBe(true);
            const method = methods[key];
            expect(method.id, `methods["${key}"].id should equal numeric key`).toBe(Number(key));
            expect(typeof method.type, 'method.type should be a string').toBe('string');
            expect(KNOWN_METHOD_TYPES, `method.type "${method.type}" should be a known type`).toContain(method.type);
        }
    });

    // ─── PM07 – methodsTypes array ───────────────────────────────────────────

    test('@api @checkout @payments PM07 - methodsTypes is a non-empty array of known payment type strings', async () => {
        const { methodsTypes } = paymentBody;

        expect(Array.isArray(methodsTypes), 'methodsTypes should be an array').toBe(true);
        expect(methodsTypes.length, 'methodsTypes should have at least 1 entry').toBeGreaterThan(0);

        for (const type of methodsTypes) {
            expect(typeof type, 'Each type should be a string').toBe('string');
            expect(KNOWN_METHOD_TYPES, `"${type}" should be a known payment type`).toContain(type);
        }

        // Credit cards must always be present (core payment method)
        expect(methodsTypes, 'methodsTypes should include "credit"').toContain('credit');
    });

    // ─── PM08 – cybersourceConfig ─────────────────────────────────────────────

    test('@api @checkout @payments PM08 - cybersourceConfig has merchants list and orgID', async () => {
        const { cybersourceConfig } = paymentBody;

        expect(cybersourceConfig, 'cybersourceConfig should have "merchants"').toHaveProperty('merchants');
        expect(cybersourceConfig, 'cybersourceConfig should have "orgID"').toHaveProperty('orgID');

        expect(Array.isArray(cybersourceConfig.merchants), 'merchants should be an array').toBe(true);
        expect(cybersourceConfig.merchants.length, 'merchants should have at least 1 entry').toBeGreaterThan(0);
        expect(typeof cybersourceConfig.orgID, 'orgID should be a string').toBe('string');
        expect(cybersourceConfig.orgID.length, 'orgID should not be empty').toBeGreaterThan(0);

        for (const merchant of cybersourceConfig.merchants) {
            expect(typeof merchant, 'Each merchant should be a string').toBe('string');
            expect(merchant.length, 'Merchant string should not be empty').toBeGreaterThan(0);
        }
    });

    // ─── PM09 – meta_data ────────────────────────────────────────────────────

    test('@api @checkout @payments PM09 - meta_data has notifications, server, client_hashed_id and is_new_customer', async () => {
        const { meta_data } = paymentBody;

        expect(meta_data, 'meta_data should have "notifications"').toHaveProperty('notifications');
        expect(meta_data, 'meta_data should have "server"').toHaveProperty('server');
        expect(meta_data, 'meta_data should have "client_hashed_id"').toHaveProperty('client_hashed_id');
        expect(meta_data, 'meta_data should have "is_new_customer"').toHaveProperty('is_new_customer');

        // server.time is a valid ISO 8601 datetime
        expect(meta_data.server.time, 'server.time should be ISO 8601').toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
        expect(isNaN(new Date(meta_data.server.time).getTime()), 'server.time should parse to a valid Date').toBe(false);

        // client_hashed_id is a non-empty hex/hash string
        expect(typeof meta_data.client_hashed_id, 'client_hashed_id should be a string').toBe('string');
        expect(meta_data.client_hashed_id.length, 'client_hashed_id should not be empty').toBeGreaterThan(0);

        expect(typeof meta_data.is_new_customer, 'is_new_customer should be a boolean').toBe('boolean');
    });

    // ─── PM10 – anonymous access ─────────────────────────────────────────────

    test('@api @checkout @payments PM10 - anonymous GET returns 4xx or 5xx (endpoint requires auth)', async ({ request }) => {
        // Call the endpoint without any session cookies — should NOT return 200
        const res = await request.get(ENDPOINT);

        expect(
            res.status(),
            'Anonymous GET to checkout/payment-method should return an error (not 200)'
        ).not.toBe(200);
    });

});
