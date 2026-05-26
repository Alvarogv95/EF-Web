const { expect } = require('@playwright/test');

const SORT_OPTIONS = [
    'Productos recomendados',
    'Mayor a menor $',
    'Menor a mayor $',
];

const PRICE_RANGES = [
    'Mayor $990',
    '$700-$989',
    '$400-$699',
    'Menor $399',
];

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class CatalogFilters {
    constructor(page) {
        this.page = page;

        // Botones principales
        this.sortButton = page.getByRole('button', { name: /Ordenar por/i });
        this.priceButton = page.getByRole('button', { name: /^Precio$/ });

        // Conteo de productos
        this.productCount = page.getByText(/\d+\s+productos?/i).first();

        // Cards de productos en el listado
        this.productCards = page.locator('.v-img__img.v-img__img--cover:not(.v-img__img--preload)');

        // Nombres de productos en el listado
        this.productNames = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');

        // Precios de productos en el listado
        this.productPrices = page.locator('.currency__integer');

        // Overlay del menú activo (sort o price)
        this.activeMenuCard = page.locator('.v-overlay--active .v-card').last();
        this.priceMenuCard = page
            .locator('.v-overlay--active .v-card')
            .filter({ has: page.locator(`input[aria-label="${PRICE_RANGES[0]}"]`) })
            .last();
    }

    // --- Validaciones de controles ---

    async validateControlsVisible() {
        await expect(this.sortButton, 'El botón de ordenamiento no es visible').toBeVisible({ timeout: 10000 });
        await expect(this.priceButton, 'El botón de filtro de precio no es visible').toBeVisible({ timeout: 5000 });
        await expect(this.productCount, 'El conteo de productos no es visible').toBeVisible({ timeout: 5000 });
    }

    async getProductCount() {
        const text = await this.productCount.textContent({ timeout: 2000 }).catch(() => '');
        const parsed = Number((text || '').match(/\d+/)?.[0] || NaN);
        if (Number.isFinite(parsed)) {
            return parsed;
        }

        // Fallback: si el contador no está disponible, al menos usamos cards renderizadas.
        return this.page.locator('article').count().catch(() => 0);
    }

    // --- Ordenamiento ---

    async openSortMenu() {
        await this.sortButton.click();
        await expect(this.activeMenuCard, 'El menú de ordenamiento no se abrió').toBeVisible({ timeout: 3000 });
    }

    async validateSortOptionsVisible() {
        for (const option of SORT_OPTIONS) {
            const btn = this.activeMenuCard.getByRole('button', { name: option });
            await expect(btn, `La opción "${option}" no es visible`).toBeVisible();
        }
    }

    async selectSortOption(optionName) {
        const previousFirstPrice = (await this.getFirstNPrices(1).catch(() => []))[0] ?? null;
        const btn = this.activeMenuCard.getByRole('button', { name: optionName });
        await btn.click();
        // Esperar a que el menú se cierre y los productos se actualicen.
        // En QA el texto del botón puede actualizar antes del reordenamiento real.
        await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        if (previousFirstPrice !== null) {
            await this.page.waitForFunction(
                (prevPrice) => {
                    const firstCard = document.querySelector('.d-flex.flex-column.ga-0.ga-md-1');
                    if (!firstCard) return false;
                    const priceContainer =
                        firstCard.querySelector('.currency__container.title-xs-semibold') ||
                        firstCard.querySelector('.currency__container:not(.text-decoration-line-through)');
                    if (!priceContainer) return false;
                    const parts = Array.from(priceContainer.querySelectorAll('.currency__integer'))
                        .map((el) => (el.textContent || '').trim())
                        .join('');
                    const currentPrice = Number(parts.replace(/[^0-9]/g, ''));
                    return Number.isFinite(currentPrice) && currentPrice > 0 && currentPrice !== prevPrice;
                },
                previousFirstPrice,
                { timeout: 8000 }
            ).catch(() => {});
        }
        await this.page.waitForTimeout(1000).catch(() => {});
    }

    async getSortButtonText() {
        if (this.sortButton && (await this.sortButton.count().catch(() => 0)) > 0) {
            const sortButtonText = ((await this.sortButton.first().textContent({ timeout: 2000 }).catch(() => '')) || '').trim();
            if (sortButtonText) {
                return sortButtonText;
            }
        }

        if (this.sortDropdown && (await this.sortDropdown.count().catch(() => 0)) > 0) {
            return ((await this.sortDropdown.first().textContent({ timeout: 2000 }).catch(() => '')) || '').trim();
        }

        return '';
    }

    // --- Filtro de precio ---

    async openPriceFilter() {
        for (let attempt = 0; attempt < 3; attempt++) {
            await this.page.keyboard.press('Escape').catch(() => {});
            await this.priceButton.click({ timeout: 3000 }).catch(async () => {
                await this.priceButton.click({ force: true, timeout: 3000 }).catch(() => {});
            });

            const opened = await this.priceMenuCard.isVisible({ timeout: 2000 }).catch(() => false);
            if (opened) {
                return;
            }

            await this.page.waitForTimeout(250).catch(() => {});
        }

        await expect(this.priceMenuCard, 'El menú de filtro de precio no se abrió').toBeVisible({ timeout: 3000 });
    }

    async validatePriceRangesVisible() {
        const menu = this.getActivePriceMenu();
        for (const range of PRICE_RANGES) {
            const checkbox = menu.locator(`input[aria-label="${range}"]`);
            await expect(checkbox, `El checkbox "${range}" no existe`).toHaveCount(1);
        }
    }

    async selectPriceRange(rangeName, { baseCount } = {}) {
        let latestCount = await this.getProductCount();

        for (let attempt = 0; attempt < 2; attempt++) {
            await this.openPriceFilter();
            const checked = await this.ensurePriceRangeChecked(rangeName);
            if (!checked) {
                await this.page.keyboard.press('Escape').catch(() => {});
                await this.page.waitForTimeout(300).catch(() => {});
                continue;
            }

            await this.page.keyboard.press('Escape').catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
            await this.page.waitForTimeout(500).catch(() => {});

            if (typeof baseCount !== 'number') {
                await this.page.waitForTimeout(1000).catch(() => {});
                return null;
            }

            const updated = await this.waitForProductsToUpdate(baseCount);
            const rangeAppliedAfterWait = await this.waitForRangeApplied(rangeName, baseCount);
            latestCount = await this.getProductCount();
            const samplePrices = await this.getFirstNPrices(8);
            const rangeApplied = this.matchesRangeSample(samplePrices, rangeName);

            if ((updated && latestCount < baseCount) || rangeAppliedAfterWait || rangeApplied) {
                return latestCount;
            }
        }

        latestCount = await this.getProductCount();
        return latestCount;
    }

    // --- Helpers de productos ---

    async getFirstNPrices(n) {
        // Toma únicamente cards visibles del listing y su precio de venta.
        const prices = await this.page.evaluate((max) => {
            const result = [];

            const cards = Array.from(document.querySelectorAll('.d-flex.flex-column.ga-0.ga-md-1'));
            for (const card of cards) {
                const rect = card.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) {
                    continue;
                }

                const nameNode = card.querySelector('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');
                const link = nameNode?.closest('a')?.getAttribute('href') || '';
                if (!nameNode || !link) {
                    continue;
                }

                const priceContainer =
                    card.querySelector('.currency__container.title-xs-semibold') ||
                    card.querySelector('.currency__container:not(.text-decoration-line-through)');
                if (!priceContainer) {
                    continue;
                }

                const integerParts = Array.from(priceContainer.querySelectorAll('.currency__integer'))
                    .map((el) => (el.textContent || '').trim())
                    .filter(Boolean);
                if (integerParts.length === 0) {
                    continue;
                }

                const numericPrice = Number(integerParts.join('').replace(/[^0-9]/g, ''));
                if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
                    continue;
                }

                result.push(numericPrice);
                if (result.length >= max) {
                    break;
                }
            }

            return result;
        }, n);
        return prices;
    }

    async getFirstNProductNames(n) {
        // Toma los nombres visibles del listing en el orden renderizado para comparar ordenamientos.
        const names = await this.page.evaluate((max) => {
            const result = [];

            const cards = Array.from(document.querySelectorAll('.d-flex.flex-column.ga-0.ga-md-1'));
            for (const card of cards) {
                const rect = card.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) {
                    continue;
                }

                const nameNode = card.querySelector('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');
                const link = nameNode?.closest('a')?.getAttribute('href') || '';
                const name = (nameNode?.textContent || '').replace(/\s+/g, ' ').trim();
                if (!name || !link) {
                    continue;
                }

                result.push(name);
                if (result.length >= max) {
                    break;
                }
            }

            return result;
        }, n);

        return names;
    }

    async waitForProductsToUpdate(previousCount) {
        return await expect
            .poll(async () => this.getProductCount(), { timeout: 7000 })
            .not.toBe(previousCount)
            .then(() => true)
            .catch(() => false);
    }

    async waitForRangeApplied(rangeName, baseCount) {
        return await expect
            .poll(async () => {
                const currentCount = await this.getProductCount();
                const prices = await this.getFirstNPrices(8);
                const countReduced = typeof baseCount === 'number' ? currentCount < baseCount : false;
                return countReduced || this.matchesRangeSample(prices, rangeName);
            }, { timeout: 7000 })
            .toBeTruthy()
            .then(() => true)
            .catch(() => false);
    }

    getActivePriceMenu() {
        return this.priceMenuCard;
    }

    async ensurePriceRangeChecked(rangeName) {
        const menu = this.getActivePriceMenu();
        const checkbox = menu.locator(`input[aria-label="${rangeName}"]`).first();
        const exactLabel = menu.locator('label').filter({
            hasText: new RegExp(`^\\s*${escapeRegExp(rangeName)}\\s*$`, 'i'),
        }).first();
        const fallbackLabel = menu.locator('label').filter({ hasText: rangeName }).first();

        await expect(checkbox, `No se encontró el checkbox para "${rangeName}"`).toBeVisible({ timeout: 5000 });

        const alreadyChecked = await checkbox.isChecked().catch(() => false);
        if (alreadyChecked) {
            return true;
        }

        // Vuetify renderiza el input real dentro de un control custom. Clickeamos
        // el contenedor del checkbox para evitar que un click forzado sobre el label
        // atraviese el overlay y abra una card de producto del catalogo.
        const selectionControl = checkbox.locator('xpath=ancestor::*[contains(@class,"v-selection-control")][1]');
        await selectionControl.scrollIntoViewIfNeeded().catch(() => {});
        await selectionControl.click({ timeout: 3000 }).catch(async () => {
            if (await exactLabel.isVisible().catch(() => false)) {
                await exactLabel.click({ timeout: 3000 }).catch(() => {});
                return;
            }

            if (await fallbackLabel.isVisible().catch(() => false)) {
                await fallbackLabel.click({ timeout: 3000 }).catch(() => {});
            }
        });

        let checked = await expect
            .poll(async () => checkbox.isChecked().catch(() => false), { timeout: 2000 })
            .toBeTruthy()
            .then(() => true)
            .catch(() => false);

        if (checked) {
            return true;
        }

        const checkedViaDom = await this.setPriceCheckboxByDom(rangeName, true);
        if (!checkedViaDom) {
            return false;
        }

        return await checkbox.isChecked().catch(() => false);
    }

    async setPriceCheckboxByDom(rangeName, shouldBeChecked) {
        return await this.page.evaluate(({ selectedRangeName, expectedChecked }) => {
            const activeCard = Array.from(document.querySelectorAll('.v-overlay--active .v-card')).find((card) => {
                return Array.from(card.querySelectorAll('input[type="checkbox"]')).some((input) => {
                    return (input.getAttribute('aria-label') || '').trim() === selectedRangeName;
                });
            });
            if (!activeCard) return false;

            const checkbox = Array.from(activeCard.querySelectorAll('input[type="checkbox"]')).find((input) => {
                return (input.getAttribute('aria-label') || '').trim() === selectedRangeName;
            });
            if (!checkbox) return false;

            if (Boolean(checkbox.checked) !== Boolean(expectedChecked)) {
                const label = checkbox.closest('label');
                if (label) {
                    label.click();
                } else {
                    checkbox.click();
                }
                checkbox.dispatchEvent(new Event('input', { bubbles: true }));
                checkbox.dispatchEvent(new Event('change', { bubbles: true }));
            }

            return Boolean(checkbox.checked) === Boolean(expectedChecked);
        }, { selectedRangeName: rangeName, expectedChecked: shouldBeChecked });
    }

    matchesRangeSample(prices, rangeName) {
        if (!Array.isArray(prices) || prices.length === 0) return false;

        const greaterThanMatch = rangeName.match(/mayor\s*\$?\s*(\d+)/i);
        if (greaterThanMatch) {
            const min = Number(greaterThanMatch[1]);
            return prices.every((price) => Number.isFinite(price) && price > min);
        }

        const lessThanMatch = rangeName.match(/menor\s*\$?\s*(\d+)/i);
        if (lessThanMatch) {
            const max = Number(lessThanMatch[1]);
            return prices.every((price) => Number.isFinite(price) && price < max);
        }

        const betweenMatch = rangeName.match(/\$?\s*(\d+)\s*-\s*\$?\s*(\d+)/i);
        if (betweenMatch) {
            const min = Number(betweenMatch[1]);
            const max = Number(betweenMatch[2]);
            return prices.every((price) => Number.isFinite(price) && price >= min && price <= max);
        }

        return false;
    }
}

module.exports = { CatalogFilters, SORT_OPTIONS, PRICE_RANGES };
