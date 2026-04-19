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

async function navigateToUrlSafely(page, targetUrl) {
    try {
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
        return true;
    } catch (error) {
        if (isNavigationInterruption(error)) {
            return false;
        }

        throw error;
    }
}

async function getListingProductCandidates(page, maxCandidates = 6) {
    const productNameLocator = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');

    await expect(productNameLocator.first(), 'No visible product names were found in the listing').toBeVisible({ timeout: 15000 });

    return productNameLocator.evaluateAll((nodes, limit) =>
        nodes
            .map((node) => {
                const link = node.closest('a');
                return {
                    href: link?.getAttribute('href') || '',
                    name: (node.textContent || '').trim(),
                };
            })
            .filter((candidate) => candidate.href && candidate.name)
            .slice(0, limit),
    maxCandidates);
}

async function openFirstProductDetailsFromListing(page, detailsProduct, listingPath) {
    const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);
    const candidates = await getListingProductCandidates(page);
    const listingUrl = new URL(listingPath, page.url());

    for (let index = 0; index < candidates.length; index++) {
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
            const navigationCompleted = await navigateToUrlSafely(page, targetUrl);
            await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

            const currentUrl = page.url();
            const currentPath = new URL(currentUrl).pathname;
            const listingPathname = listingUrl.pathname;

            const stillInListing = currentPath === listingPathname && !isLikelyPdpUrl(currentUrl);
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
