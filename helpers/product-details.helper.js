const { expect } = require('@playwright/test');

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

    for (let index = 0; index < candidates.length; index++) {
        const candidate = candidates[index];

        if (index > 0 && listingPath) {
            await page.goto(listingPath, { waitUntil: 'domcontentloaded' });
        }

        await page.goto(candidate.href, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle').catch(() => {});

        const isNotFound = await notFoundTitle.isVisible().catch(() => false);
        if (isNotFound) {
            continue;
        }

        if (
            await detailsProduct.addToCartButton.isVisible().catch(() => false) ||
            await detailsProduct.productTitle.isVisible().catch(() => false) ||
            /\/product\//.test(page.url())
        ) {
            return candidate.name;
        }
    }

    throw new Error('Could not open a stable PDP from the listing after trying the visible product candidates.');
}

module.exports = {
    openFirstProductDetailsFromListing,
};
