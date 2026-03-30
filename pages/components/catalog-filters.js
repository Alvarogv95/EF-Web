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
        this.activeMenuCard = page.locator('.v-overlay--active .v-card');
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
        await this.priceButton.click();
        await expect(this.activeMenuCard, 'El menú de filtro de precio no se abrió').toBeVisible({ timeout: 3000 });
    }

    async validatePriceRangesVisible() {
        for (const range of PRICE_RANGES) {
            const checkbox = this.activeMenuCard.locator(`input[aria-label="${range}"]`);
            await expect(checkbox, `El checkbox "${range}" no existe`).toHaveCount(1);
        }
    }

    async selectPriceRange(rangeName, { baseCount } = {}) {
        let latestCount = await this.getProductCount();

        for (let attempt = 0; attempt < 2; attempt++) {
            await this.openPriceFilter();
            const label = this.activeMenuCard.locator('label').filter({ hasText: rangeName }).first();
            const checkbox = this.activeMenuCard.locator(`input[aria-label="${rangeName}"]`).first();

            await expect(label, `No se encontró el label para "${rangeName}"`).toBeVisible({ timeout: 5000 });
            const currentlyChecked = await checkbox.isChecked().catch(() => false);
            if (!currentlyChecked) {
                await label.click({ force: true });
            }

            await this.page.keyboard.press('Escape').catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

            if (typeof baseCount !== 'number') {
                await this.page.waitForTimeout(1000);
                return null;
            }

            const updated = await this.waitForProductsToUpdate(baseCount);
            latestCount = await this.getProductCount();
            if (updated && latestCount < baseCount) {
                return latestCount;
            }

            // Reintento: forzamos toggle (off -> on) para asegurar que el filtro se aplique.
            await this.openPriceFilter();
            const retryLabel = this.activeMenuCard.locator('label').filter({ hasText: rangeName }).first();
            const retryCheckbox = this.activeMenuCard.locator(`input[aria-label="${rangeName}"]`).first();

            if (await retryCheckbox.isChecked().catch(() => false)) {
                await retryLabel.click({ force: true }).catch(() => {});
                await this.page.waitForTimeout(250);
            }

            await retryLabel.click({ force: true }).catch(() => {});
            await this.page.keyboard.press('Escape').catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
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

    async waitForProductsToUpdate(previousCount) {
        return await expect
            .poll(async () => this.getProductCount(), { timeout: 10000 })
            .not.toBe(previousCount)
            .then(() => true)
            .catch(() => false);
    }
}

module.exports = { CatalogFilters, SORT_OPTIONS, PRICE_RANGES };
