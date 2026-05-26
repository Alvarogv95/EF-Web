const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar salud de destinos (links) del CMS Footer.
// Validaciones clave:
// 1) URLs recolectadas desde secciones del footer.
// 2) Estado HTTP aceptable para enlaces internos y externos.

const ENDPOINT = '/api/cms/footer';
const SOCIAL_OR_CONTACT_URL_RE = /(api\.whatsapp\.com|facebook\.com|instagram\.com|tiktok\.com|x\.com)\//i;

/**
 * @param {number} status
 * @param {string} url
 */
function assertDestinationStatus(status, url) {
    expect(
        status,
        `${url} should respond (got ${status})`
    ).toBeGreaterThanOrEqual(200);
    expect(
        status,
        `${url} should not be a client/server error (got ${status})`
    ).toBeLessThan(400);
}

/**
 * Redes y WhatsApp suelen responder 400/401/403/429 a clientes automatizados.
 * Validamos que el enlace no esté roto (404/410) y que no sea error de servidor.
 * @param {number} status
 * @param {string} url
 */
function assertSocialOrContactDestinationStatus(status, url) {
    const isSocialOrWa = SOCIAL_OR_CONTACT_URL_RE.test(url);

    if (isSocialOrWa) {
        expect(
            [404, 410],
            `${url} no debería ser enlace muerto (404/410); got ${status}`
        ).not.toContain(status);
        expect(status, `${url} no debería ser error 5xx; got ${status}`).toBeLessThan(500);
        return;
    }

    assertDestinationStatus(status, url);
}

async function getDestinationStatus(request, url, { timeout = 20000, attempts = 2 } = {}) {
    let lastError = null;
    const statusHistory = [];

    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            const res = await request.get(url, {
                maxRedirects: 10,
                timeout,
                failOnStatusCode: false,
            });
            const status = res.status();
            statusHistory.push(status);

            // Los links internos del footer pueden responder 502/5xx de forma transitoria
            // cuando la suite completa hace varias lecturas seguidas. Reintentamos esos
            // estados antes de declarar que el destino está roto.
            const shouldRetryStatus = status === 408 || status === 425 || status === 429 || status >= 500;
            if (shouldRetryStatus && attempt < attempts) {
                await new Promise(resolve => setTimeout(resolve, 500 * attempt));
                continue;
            }

            return {
                ok: true,
                status,
                attempt,
                statusHistory,
            };
        } catch (error) {
            lastError = error;
            await new Promise(resolve => setTimeout(resolve, 500 * attempt));
        }
    }

    return {
        ok: false,
        status: 0,
        statusHistory,
        error: String(lastError?.message || lastError || 'unknown request error').split('\n')[0],
    };
}

function assertValidDestinationUrl(url) {
    expect(() => new URL(url), `${url} should be a valid absolute URL`).not.toThrow();
}

async function getFooterJson(request) {
    const res = await request.get(ENDPOINT);
    expect(res.status(), `${ENDPOINT} should return 200`).toBe(200);
    return res.json();
}

function isLikelyExternalUrl(url) {
    return /^https?:\/\//i.test(String(url || ''));
}

/**
 * Collects unique destination URLs from footer navigation sections (ayuda / legal / marketing).
 * Excludes contact & payment blocks (covered separately or non-page links).
 */
function collectSectionDestinationUrls(body) {
    const urls = new Set();
    for (const section of body.sections || []) {
        for (const item of section.items || []) {
            const dest = item?.destination;
            if (dest?.type === 'url' && typeof dest.content === 'string' && dest.content.length > 0) {
                urls.add(dest.content);
            }
        }
    }
    return [...urls];
}

function collectContactDestinationUrls(body) {
    const urls = new Set();
    for (const item of body.contact_us?.items || []) {
        const dest = item?.destination;
        if (dest?.type === 'url' && typeof dest.content === 'string' && dest.content.length > 0) {
            urls.add(dest.content);
        }
    }
    return [...urls];
}

test.describe('CMS Footer destinations — marketing / legal link health', () => {

    test('@regression @api @site @footer @health ML-API-01 section links return 2xx/3xx', async ({ request }) => {
        test.setTimeout(120000);
        const body = await getFooterJson(request);
        const urls = collectSectionDestinationUrls(body);

        expect(urls.length, 'CMS footer should expose at least one section destination').toBeGreaterThan(0);

        for (const url of urls) {
            assertValidDestinationUrl(url);
            const timeout = isLikelyExternalUrl(url) ? 20000 : 45000;
            const result = await getDestinationStatus(request, url, { timeout, attempts: 2 });

            expect(
                result.ok,
                `${url} should respond after retries. Status history: ${result.statusHistory?.join(', ') || 'none'}. Last error: ${result.error || 'none'}`
            ).toBe(true);
            assertDestinationStatus(result.status, `${url} (status history: ${result.statusHistory?.join(', ') || result.status})`);
        }
    });

    test('@regression @api @site @footer @health ML-API-02 contact / social destinations are reachable', async ({ request }) => {
        const body = await getFooterJson(request);
        const urls = collectContactDestinationUrls(body);

        expect(urls.length, 'contact_us should expose destinations').toBeGreaterThan(0);

        for (const url of urls) {
            assertValidDestinationUrl(url);
            const result = await getDestinationStatus(request, url, { timeout: 20000, attempts: 2 });

            if (!result.ok && SOCIAL_OR_CONTACT_URL_RE.test(url)) {
                test.info().annotations.push({
                    type: 'third-party-link-probe-unavailable',
                    description: `${url} no respondio desde el runner: ${result.error}`,
                });
                continue;
            }

            expect(
                result.ok,
                `${url} should respond after retries. Status history: ${result.statusHistory?.join(', ') || 'none'}. Last error: ${result.error || 'none'}`
            ).toBe(true);
            assertSocialOrContactDestinationStatus(result.status, `${url} (status history: ${result.statusHistory?.join(', ') || result.status})`);
        }
    });
});
