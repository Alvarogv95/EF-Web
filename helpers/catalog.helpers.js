// helpers de catalogo de productos
const { expect } = require('@playwright/test');
const { catalogPath } = require('./routes.helper');
const { SelectDate } = require('./DateToday.helper');
const { DetailsProducto } = require('../pages/detailsProduct');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

function isNavigationInterruption(error) {
    const message = String(error?.message || error || '');
    return /interrupted by another navigation|ERR_ABORTED|NS_BINDING_ABORTED|frame was detached|timeout/i.test(message);
}

function isPageClosedError(error) {
    const message = String(error?.message || error || '');
    return /target page, context or browser has been closed|has been closed/i.test(message);
}

function isDeliveryDateResolutionError(error) {
    const message = String(error?.message || error || '');
    return /delivery-date dialog|delivery date|PDP add-to-cart action was not reflected/i.test(message);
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
        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});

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
        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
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

    return null;
}

async function getCartBadgeCount(page) {
    const cartButton = page.getByRole('button', { name: /abrir carrito de compras/i }).first();
    const badgeText = ((await cartButton.locator('[role="status"]').first().textContent({ timeout: 1200 }).catch(() => '')) || '')
        .replace(/[^0-9]/g, '');
    return badgeText ? Number(badgeText) : 0;
}

async function getProductCardPrice(productCard) {
    const priceContainer = productCard
        .locator('.currency__container.title-xs-semibold, .currency__container:not(.text-decoration-line-through)')
        .first();
    const integerParts = await priceContainer
        .locator('.currency__integer')
        .allTextContents()
        .catch(() => []);

    const normalizedParts = integerParts
        .map((part) => part.replace(/\s+/g, '').replace(/[^0-9]/g, ''))
        .filter(Boolean);

    // La UI puede renderizar $1,020.00 como ["1", "020"].
    // Unimos las partes para usar el precio real como referencia del carrito.
    if (normalizedParts.length > 1 && normalizedParts[normalizedParts.length - 1].length <= 2) {
        normalizedParts.pop();
    }

    return normalizedParts.join('') || null;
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
            timeout: 20000,
        })
        .toBe(true);
}

async function getProductHrefFromListing(page, index) {
    await ensureCatalogListingReady(page, index);

    const productCard = page.locator('article').nth(index);
    const hrefFromVisibleLink = await productCard
        .locator('a[href^="/florerias-"]')
        .first()
        .getAttribute('href')
        .catch(() => null);

    if (hrefFromVisibleLink) {
        return hrefFromVisibleLink;
    }

    const hrefFromCard = await productCard.evaluate((element) => {
        const candidate = element.querySelector('a[href^="/florerias-"]');
        return candidate?.getAttribute('href') || null;
    }).catch(() => null);

    if (hrefFromCard) {
        return hrefFromCard;
    }

    throw new Error(`Could not resolve a PDP href from catalog card at index ${index}.`);
}

async function ensureDeliveryDateSelectedInPdp(page, detailsProduct, { maxAttempts = 1 } = {}) {
    const readDeliveryDateText = async () =>
        ((await detailsProduct.deliveryDate.textContent({ timeout: 1000 }).catch(() => '')) || '').trim();

    const initialText = await readDeliveryDateText();
    if (initialText && !DELIVERY_DATE_PLACEHOLDER.test(initialText)) {
        return true;
    }

    // En PDP acotamos los intentos para no consumir todo el timeout del spec
    // cuando QA no confirma visualmente la fecha aunque el producto sí pueda agregarse.
    const helperResult = await SelectDate(page, { maxAttempts }).catch(() => false);
    const updatedText = await readDeliveryDateText();

    return Boolean(
        helperResult ||
        (updatedText && !DELIVERY_DATE_PLACEHOLDER.test(updatedText))
    );
}

async function waitForPdpCartUpdateSignal(page, previousBadgeCount, { timeout = 15000 } = {}) {
    const overlay = page
        .locator('.v-overlay__content:visible')
        .filter({ has: page.getByTestId('shopping-cart-gotocart').first() })
        .last();

    await expect
        .poll(async () => {
            if (await overlay.isVisible().catch(() => false)) {
                return true;
            }

            const currentBadgeCount = await getCartBadgeCount(page);
            return currentBadgeCount > previousBadgeCount;
        }, {
            message: 'PDP add-to-cart action was not reflected in overlay or cart badge',
            timeout,
        })
        .toBe(true);

    return true;
}

async function addProductThroughPdp(page, index) {
    const previousBadgeCount = await getCartBadgeCount(page);
    const productHref = await getProductHrefFromListing(page, index);

    await page.goto(productHref, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});

    const detailsProduct = new DetailsProducto(page);
    await detailsProduct.waitForLoaded({ allowShippingGate: true });

    const productName = await detailsProduct.getProductName().catch(() => null);
    const productPrice = await detailsProduct.getProductPrice().catch(() => null);

    const deliveryDateSelected = await ensureDeliveryDateSelectedInPdp(page, detailsProduct, { maxAttempts: 1 });
    if (!deliveryDateSelected) {
        // Some environments keep date context preselected but hidden; continue and
        // rely on add-to-cart signals instead of failing early.
        console.log(`⚠️ Delivery date was not explicitly selected in PDP for product index ${index}; continuing add-to-cart flow.`);
    }

    const dateDialog = detailsProduct.getDeliveryDateDialog();
    let cartUpdated = false;

    for (let attempt = 0; attempt < 3 && !cartUpdated; attempt++) {
        await detailsProduct.waitForLoaded({ allowShippingGate: true });
        await detailsProduct.clickAddToCart();

        if (await dateDialog.isVisible().catch(() => false)) {
            const deliveryDateResolved = await ensureDeliveryDateSelectedInPdp(page, detailsProduct, { maxAttempts: 2 });
            if (!deliveryDateResolved) {
                if (attempt === 2) {
                    throw new Error(`PDP add-to-cart reopened the delivery-date dialog and it could not be resolved for product index ${index}.`);
                }
                continue;
            }

            await detailsProduct.clickAddToCart();
        }

        // En QA la fecha a veces queda como placeholder en PDP aunque el usuario
        // haya elegido un dia. Si el click no se refleja, reintentamos seleccionar
        // fecha y volver a agregar antes de reportar fallo del carrito.
        cartUpdated = await waitForPdpCartUpdateSignal(page, previousBadgeCount, { timeout: 8000 })
            .then(() => true)
            .catch(async () => {
                await ensureDeliveryDateSelectedInPdp(page, detailsProduct, { maxAttempts: 2 }).catch(() => false);
                await page.waitForTimeout(500);
                return false;
            });
    }

    if (!cartUpdated) {
        await waitForPdpCartUpdateSignal(page, previousBadgeCount);
    }

    return {
        source: 'pdp',
        productName,
        productPrice,
        productHref,
    };
}

async function addProductToCart(page, index) {
    for (let attempt = 0; attempt < 3; attempt++) {
        await ensureCatalogListingReady(page, index);

        const addButton = await getAddButton(page, index);

        try {
            if (!addButton) {
                const pdpProductDetails = await addProductThroughPdp(page, index);
                console.log('Product opened in PDP and added to cart');
                return pdpProductDetails;
            }

            const productCard = page.locator('article').nth(index);
            const previousBadgeCount = await getCartBadgeCount(page);
            const productName = ((await productCard.locator('p, h2, h3, h4').first().textContent().catch(() => '')) || '').trim() || null;
            const productPrice = await getProductCardPrice(productCard);

            await productCard.scrollIntoViewIfNeeded().catch(() => {});

            if (!(await addButton.isVisible().catch(() => false))) {
                await productCard.hover().catch(() => {});
            }

            await expect(addButton, 'The add-to-cart CTA should be visible before click').toBeVisible({ timeout: 5000 });
            const clicked = await addButton.click({ timeout: 5000 }).then(() => true).catch(() => false);
            if (!clicked) {
                await addButton.click({ force: true, timeout: 5000 });
            }

            await waitForCartUpdateSignal(page, previousBadgeCount, index);
            console.log('Product hover and click completed');
            return {
                source: 'listing',
                productName,
                productPrice,
            };
        } catch (error) {
            if (isPageClosedError(error)) {
                throw error;
            }

            // Si el problema real es que QA no pudo resolver disponibilidad/fecha
            // en PDP, no repetimos el mismo producto hasta consumir todo el timeout
            // del spec. Los flujos que dependen de carrito pueden decidir si esto
            // debe ser skip controlado o falla funcional.
            if (isDeliveryDateResolutionError(error)) {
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
    return await addProductToCart(page, 0)
} // end async function

async function addSecondProductToCart(page){
    return await addProductToCart(page, 1)
}

module.exports = {
    addFirstProductToCart,
    addSecondProductToCart
} // end module exports
