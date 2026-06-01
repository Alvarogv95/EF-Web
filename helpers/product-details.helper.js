const { expect } = require('@playwright/test');

function isNavigationInterruption(error) {
    const message = String(error?.message || '').toLowerCase();
    return (
        message.includes('interrupted by another navigation') ||
        message.includes('err_aborted') ||
        message.includes('ns_binding_aborted') ||
        message.includes('frame was detached')
    );
}

function isLikelyPdpUrl(url) {
    return /\/florerias-[^/]+\/[^/?#]+\/[^/?#]+/i.test(url);
}

async function navigateToUrlSafely(page, targetUrl, timeout = 12000) {
    try {
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout });
        return true;
    } catch (error) {
        if (isNavigationInterruption(error)) {
            return false;
        }

        throw error;
    }
}

async function isDeliveryGateVisible(page) {
    return page.getByText(/¿A dónde quieres enviar\?/i).first().isVisible().catch(() => false);
}

async function getListingProductCandidates(page, maxCandidates = 6) {
    const productCardLocator = page.locator('article');

    await expect
        .poll(async () => productCardLocator.count().catch(() => 0), {
            timeout: 15000,
            message: 'No visible product cards were found in the listing',
        })
        .toBeGreaterThan(0);

    return productCardLocator.evaluateAll((cards, limit) => {
        const seenHrefs = new Set();

        return cards
            .map((card) => {
                const links = [...card.querySelectorAll('a[href*="/florerias-"]')];
                const link = links.find((candidate) => candidate.textContent?.trim())
                    || links.find((candidate) => candidate.querySelector('img[alt]'))
                    || links[0];
                const href = link?.getAttribute('href') || '';
                const imageAlt = link?.querySelector('img[alt]')?.getAttribute('alt') || '';
                const rawName = (link?.textContent || imageAlt || '').replace(/\s+/g, ' ').trim();
                const skuFromHref = href.split('?')[0].split('/').filter(Boolean).pop() || '';
                const name = skuFromHref && rawName.endsWith(` ${skuFromHref}`)
                    ? rawName.slice(0, -skuFromHref.length).trim()
                    : rawName;

                return {
                    href,
                    name,
                };
            })
            .filter((candidate) => {
                if (!candidate.href || !candidate.name || seenHrefs.has(candidate.href)) {
                    return false;
                }

                seenHrefs.add(candidate.href);
                return true;
            })
            .slice(0, limit);
    }, maxCandidates);
}

async function openFirstProductDetailsFromListing(page, detailsProduct, listingPath) {
    const startedAt = Date.now();
    const maxOpenDurationMs = 45000;

    // Bail out immediately if the listing page is gated by a location selector.
    // Trying to navigate to candidate PDPs when the gate is active always redirects
    // back to the listing, so we would burn the entire test timeout looping.
    if (await isDeliveryGateVisible(page)) {
        throw new Error('Listing delivery gate is blocking product navigation — location context was not persisted to the listing.');
    }

    const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);
    const candidates = await getListingProductCandidates(page);
    const listingUrl = new URL(listingPath, page.url());

    for (let index = 0; index < candidates.length; index++) {
        if (Date.now() - startedAt > maxOpenDurationMs) {
            throw new Error('Could not open a stable PDP before the product navigation budget expired.');
        }

        const candidate = candidates[index];

        if (index > 0 && listingPath) {
            await navigateToUrlSafely(page, listingPath);
        }

        const candidateUrl = new URL(candidate.href, page.url());
        const navigationAttempts = [candidateUrl.toString()];
        const candidateWithoutQuery = `${candidateUrl.origin}${candidateUrl.pathname}`;
        if (candidateWithoutQuery !== candidateUrl.toString()) {
            navigationAttempts.push(candidateWithoutQuery);
        }

        let openedCandidate = false;

        for (const targetUrl of navigationAttempts) {
            if (Date.now() - startedAt > maxOpenDurationMs) {
                throw new Error('Could not open a stable PDP before the product navigation budget expired.');
            }

            const navigationCompleted = await navigateToUrlSafely(page, targetUrl);
            await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});

            const currentUrl = page.url();
            const currentPath = new URL(currentUrl).pathname;
            const listingPathname = listingUrl.pathname;

            const stillInListing = currentPath === listingPathname && !isLikelyPdpUrl(currentUrl);

            // If the navigation redirected back to the listing and the delivery gate is
            // blocking the page, bail out immediately rather than looping through all
            // candidates — each would hit the same wall and burn the test timeout.
            if (stillInListing && await isDeliveryGateVisible(page)) {
                throw new Error('Listing delivery gate is blocking product navigation — location context was not persisted to the listing.');
            }

            if (!navigationCompleted && stillInListing) {
                continue;
            }

            const isNotFound = await notFoundTitle.isVisible().catch(() => false);
            if (isNotFound) {
                continue;
            }

            if (
                await detailsProduct.addToCartButton.isVisible().catch(() => false) ||
                await detailsProduct.productTitle.isVisible().catch(() => false) ||
                isLikelyPdpUrl(currentUrl) ||
                /\/product\//.test(currentUrl)
            ) {
                openedCandidate = true;
                break;
            }
        }

        if (openedCandidate) {
            return candidate.name;
        }
    }

    throw new Error('Could not open a stable PDP from the listing after trying the visible product candidates.');
}

module.exports = {
    openFirstProductDetailsFromListing,
};
