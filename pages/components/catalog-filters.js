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
        this.productCount = page.getByText(/^\d+ productos?$/);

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
        const text = await this.productCount.textContent();
        return parseInt(text, 10);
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
        const btn = this.activeMenuCard.getByRole('button', { name: optionName });
        await btn.click();
        // Esperar a que el menú se cierre y los productos se actualicen
        await this.page.waitForTimeout(1500);
    }

    async getSortButtonText() {
        return (await this.sortButton.textContent())?.trim();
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

    async selectPriceRange(rangeName) {
        const label = this.activeMenuCard.locator('label').filter({ hasText: rangeName });
        await label.click();
        // Esperar a que el filtro se aplique
        await this.page.waitForTimeout(2000);
    }

    // --- Helpers de productos ---

    async getFirstNPrices(n) {
        // Cada product card tiene un .currency__container con múltiples .currency__integer.
        // Excluir precios tachados (text-decoration-line-through) que son precios originales
        // antes de descuento. Tomar solo el precio de venta (title-xs-semibold o sin tachado).
        const prices = await this.page.evaluate((max) => {
            const containers = document.querySelectorAll(
                '.currency__container.title-xs-semibold, ' +
                '.currency__container:not(.text-decoration-line-through)'
            );
            const seen = new Set();
            const result = [];
            for (const c of containers) {
                // Evitar duplicados del mismo producto (un producto puede tener precio normal y rojo)
                const card = c.closest('.d-flex.flex-column.ga-0.ga-md-1');
                if (!card || seen.has(card)) continue;
                seen.add(card);

                const integers = c.querySelectorAll('.currency__integer');
                const priceStr = Array.from(integers).map(el => el.textContent?.trim()).join('');
                const num = parseInt(priceStr.replace(/[^0-9]/g, ''), 10);
                if (!isNaN(num) && num > 0) result.push(num);
                if (result.length >= max) break;
            }
            return result;
        }, n);
        return prices;
    }

    async waitForProductsToUpdate(previousCount) {
        // Esperar a que el conteo de productos cambie o a que se re-rendericen
        await this.page.waitForFunction(
            (prev) => {
                const countEl = document.querySelector('.ml-auto.body-2-regular, span.body-2-regular');
                if (!countEl) return false;
                const text = countEl.textContent?.trim();
                const current = parseInt(text, 10);
                return !isNaN(current) && current !== prev;
            },
            previousCount,
            { timeout: 10000 }
        ).catch(() => {});
    }
}

module.exports = { CatalogFilters, SORT_OPTIONS, PRICE_RANGES };
