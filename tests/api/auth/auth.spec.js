/**
 * Auth API - NextAuth.js endpoints
 *
 * Covers four low-level authentication endpoints provided by NextAuth:
 *
 * GET /api/auth/session
 *   Returns the current session. Returns {} when no active session exists
 *   (or when called client-side without SSR context). The actual session
 *   object is only available server-side via NextAuth's getServerSession().
 *
 * GET /api/auth/csrf
 *   Returns a CSRF token required to protect form submissions and auth flows.
 *   Always returns 200 with { csrfToken: string }.
 *
 * GET /api/auth/providers
 *   Returns the list of configured authentication providers (credentials,
 *   OAuth, etc.). Each provider includes id, name, type, signinUrl and
 *   callbackUrl.
 *
 * GET /api/auth/customer/state
 *   Returns 204 No Content. Used internally to signal the customer's
 *   auth state to client-side code without exposing sensitive data.
 *
 * None of these require authentication to call — they are public endpoints.
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el contrato base de autenticacion y salud de los endpoints de auth.
// Validaciones clave:
// 1) Codigos de estado esperados por escenario.
// 2) Estructura minima de respuesta y mensajes de error/ok.

test.describe('Auth API - NextAuth endpoints', () => {

    // -------------------------------------------------------------------------
    // GET /api/auth/session
    // -------------------------------------------------------------------------

    test.describe('GET /api/auth/session', () => {

        test('@api @auth AS01 - returns 200 with JSON content-type', async ({ request }) => {
            const res = await request.get('/api/auth/session');
            expect(res.status(), 'session should return 200').toBe(200);
            expect(
                res.headers()['content-type'],
                'content-type should be application/json'
            ).toContain('application/json');
        });

        test('@api @auth AS02 - anonymous session returns empty object', async ({ request }) => {
            const body = await (await request.get('/api/auth/session')).json();
            expect(
                typeof body,
                'body should be an object'
            ).toBe('object');
            expect(
                Object.keys(body).length,
                'anonymous session should return an empty object (no user data exposed)'
            ).toBe(0);
        });

    });

    // -------------------------------------------------------------------------
    // GET /api/auth/csrf
    // -------------------------------------------------------------------------

    test.describe('GET /api/auth/csrf', () => {

        test('@api @auth AC01 - returns 200 with a csrfToken field', async ({ request }) => {
            const res = await request.get('/api/auth/csrf');
            expect(res.status(), 'csrf should return 200').toBe(200);

            const body = await res.json();
            expect(body, 'Response should have "csrfToken"').toHaveProperty('csrfToken');
            expect(typeof body.csrfToken, 'csrfToken should be a string').toBe('string');
            expect(body.csrfToken.length, 'csrfToken should not be empty').toBeGreaterThan(0);
        });

        test('@api @auth AC02 - csrfToken is a hex string of sufficient length', async ({ request }) => {
            const { csrfToken } = await (await request.get('/api/auth/csrf')).json();
            expect(
                csrfToken,
                'csrfToken should be a lowercase hex string'
            ).toMatch(/^[0-9a-f]+$/);
            expect(
                csrfToken.length,
                'csrfToken should have >= 32 hex characters'
            ).toBeGreaterThanOrEqual(32);
        });

        test('@api @auth AC03 - every response returns a non-empty hex token (request-scoped)', async ({ request }) => {
            /**
             * NextAuth generates a fresh CSRF token per anonymous request when
             * there is no existing next-auth.csrf-token cookie. Each call is
             * independent and returns a valid, unique token — this is expected
             * behaviour for stateless/anonymous contexts.
             */
            const [res1, res2] = await Promise.all([
                request.get('/api/auth/csrf'),
                request.get('/api/auth/csrf'),
            ]);
            const { csrfToken: token1 } = await res1.json();
            const { csrfToken: token2 } = await res2.json();

            expect(token1, 'First token should be a non-empty hex string').toMatch(/^[0-9a-f]+$/);
            expect(token2, 'Second token should be a non-empty hex string').toMatch(/^[0-9a-f]+$/);
            // Tokens are different because each anonymous request starts a new cookie-less session
            expect(token1).not.toBe(token2);
        });

    });

    // -------------------------------------------------------------------------
    // GET /api/auth/providers
    // -------------------------------------------------------------------------

    test.describe('GET /api/auth/providers', () => {

        test('@api @auth AP01 - returns 200 with at least the credentials provider', async ({ request }) => {
            const res = await request.get('/api/auth/providers');
            expect(res.status(), 'providers should return 200').toBe(200);

            const body = await res.json();
            expect(body, 'Response should include "credentials" provider').toHaveProperty('credentials');
        });

        test('@api @auth AP02 - each provider has id, name, type, signinUrl and callbackUrl', async ({ request }) => {
            const body = await (await request.get('/api/auth/providers')).json();

            for (const [key, provider] of Object.entries(body)) {
                expect(provider, `"${key}" should have "id"`).toHaveProperty('id');
                expect(provider, `"${key}" should have "name"`).toHaveProperty('name');
                expect(provider, `"${key}" should have "type"`).toHaveProperty('type');
                expect(provider, `"${key}" should have "signinUrl"`).toHaveProperty('signinUrl');
                expect(provider, `"${key}" should have "callbackUrl"`).toHaveProperty('callbackUrl');

                expect(provider.id, `provider id should match key "${key}"`).toBe(key);
                expect(typeof provider.name, 'name should be a string').toBe('string');
                expect(provider.name.length, 'name should not be empty').toBeGreaterThan(0);
                expect(provider.signinUrl, 'signinUrl should be an https URL').toMatch(/^https:\/\//);
                expect(provider.callbackUrl, 'callbackUrl should be an https URL').toMatch(/^https:\/\//);
            }
        });

        test('@api @auth AP03 - credentials provider has correct type', async ({ request }) => {
            const { credentials } = await (await request.get('/api/auth/providers')).json();
            expect(credentials.type, 'credentials.type should be "credentials"').toBe('credentials');
        });

        test('@api @auth AP04 - OAuth providers (facebook, google) have type "oauth"', async ({ request }) => {
            const body = await (await request.get('/api/auth/providers')).json();
            const oauthProviders = Object.values(body).filter(p => p.id !== 'credentials');

            for (const provider of oauthProviders) {
                expect(
                    provider.type,
                    `"${provider.id}" should have type "oauth"`
                ).toBe('oauth');
            }
        });

    });

    // -------------------------------------------------------------------------
    // GET /api/auth/customer/state
    // -------------------------------------------------------------------------

    test.describe('GET /api/auth/customer/state', () => {

        test('@api @auth ACS01 - returns 204 No Content for anonymous requests', async ({ request }) => {
            const res = await request.get('/api/auth/customer/state');
            expect(
                res.status(),
                'customer/state should return 204 No Content'
            ).toBe(204);
        });

        test('@api @auth ACS02 - response body is empty', async ({ request }) => {
            const res = await request.get('/api/auth/customer/state');
            const text = await res.text();
            expect(
                text.length,
                '204 response body should be empty'
            ).toBe(0);
        });

    });

});
