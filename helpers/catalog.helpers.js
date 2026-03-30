// helpers de catalogo de productos
const { expect } = require('@playwright/test');
const { catalogPath } = require('./routes.helper');

function isNavigationInterruption(error) {
    const message = String(error?.message || error || '');
    return /interrupted by another navigation|ERR_ABORTED|NS_BINDING_ABORTED|frame was detached|timeout/i.test(message);
}

function isPageClosedError(error) {
    const message = String(error?.message || error || '');
    return /target page, context or browser has been closed|has been closed/i.test(message);
}

async function safeGotoCatalog(page) {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded', timeout: 20000 });
        } catch (error) {
            if (!isNavigationInterruption(error)) {
                throw error;
            }
        }

        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

        const has404 = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
        const has502 = await page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);

        if (!has404 && !has502) {
            return;
        }

        await page.waitForTimeout(400);
    }
}

async function ensureCatalogListingReady(page, index) {
    const productCardLocator = page.locator('article');
    const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);

    for (let attempt = 0; attempt < 3; attempt++) {
        const has404 = await notFoundTitle.isVisible().catch(() => false);
        const cardCount = await productCardLocator.count().catch(() => 0);

        if (!has404 && cardCount > index) {
            return;
        }

        await safeGotoCatalog(page);
    }

    throw new Error(`Catalog listing was not ready after 3 attempts for product index ${index}.`);
}

async function getAddButton(page, index) {
    const productCard = page.locator('article').nth(index);
    const addButtonByTestId = page.getByTestId('add-to-cart-icon').nth(index);
    const addButtonByPlus = productCard.getByRole('button', { name: /^\+$/ }).first();

    if (await addButtonByTestId.isVisible().catch(() => false)) {
        return addButtonByTestId;
    }

    if (await addButtonByPlus.isVisible().catch(() => false)) {
        return addButtonByPlus;
    }

    return page.locator('.d-flex.flex-row.align-center.justify-center.title-m-regular.h-100').nth(index);
}

async function getCartBadgeCount(page) {
    const cartButton = page.getByRole('button', { name: /abrir carrito de compras/i }).first();
    const badgeText = ((await cartButton.locator('[role="status"]').first().textContent({ timeout: 1200 }).catch(() => '')) || '')
        .replace(/[^0-9]/g, '');
    return badgeText ? Number(badgeText) : 0;
}

async function waitForCartUpdateSignal(page, previousBadgeCount, productIndex) {
    const overlay = page
        .locator('.v-overlay__content:visible')
        .filter({ has: page.getByRole('button', { name: /ir al carrito/i }).first() })
        .last();
    const productCard = page.locator('article').nth(productIndex);
    const productQuantityInput = productCard.locator('input[inputmode="numeric"]').first();
    const plusButton = productCard.getByRole('button', { name: /^\+$/ }).first();

    await expect
        .poll(async () => {
            if (await overlay.isVisible().catch(() => false)) {
                return true;
            }

            const currentBadgeCount = await getCartBadgeCount(page);
            if (currentBadgeCount > previousBadgeCount) {
                return true;
            }

            if (await productQuantityInput.isVisible().catch(() => false)) {
                return true;
            }

            const plusVisible = await plusButton.isVisible().catch(() => false);
            return !plusVisible;
        }, {
            message: 'Add-to-cart action was not reflected in overlay or cart badge',
            timeout: 12000,
        })
        .toBe(true);
}

async function addProductToCart(page, index) {
    for (let attempt = 0; attempt < 3; attempt++) {
        await ensureCatalogListingReady(page, index);

        const productCard = page.locator('article').nth(index);
        const previousBadgeCount = await getCartBadgeCount(page);
        const addButton = await getAddButton(page, index);

        await productCard.scrollIntoViewIfNeeded().catch(() => {});

        if (!(await addButton.isVisible().catch(() => false))) {
            const productCardImage = productCard.locator('.v-img__img.v-img__img--cover:not(.v-img__img--preload)').first();
            await productCardImage.hover().catch(() => {});
        }

        try {
            await expect(addButton, 'The add-to-cart CTA should be visible before click').toBeVisible({ timeout: 5000 });
            await addButton.click({ timeout: 5000 });
        } catch (error) {
            if (isPageClosedError(error)) {
                throw error;
            }

            await addButton.click({ force: true, timeout: 5000 });
        }

        try {
            await waitForCartUpdateSignal(page, previousBadgeCount, index);
            console.log('Product hover and click completed');
            return;
        } catch (error) {
            if (isPageClosedError(error)) {
                throw error;
            }

            if (attempt === 2) {
                throw error;
            }

            await safeGotoCatalog(page);
        }
    }
}

async function addFirstProductToCart(page) {
    await addProductToCart(page, 0)
} // end async function

async function addSecondProductToCart(page){
    await addProductToCart(page, 1)
}

module.exports = {
    addFirstProductToCart,
    addSecondProductToCart
} // end module exports
