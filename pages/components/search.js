const { expect } = require('@playwright/test');
const { catalogPath } = require('../../helpers/routes.helper');

class Search {
    constructor(page) {
        this.page = page;

        // Barra de búsqueda
        this.searchInput = page.getByPlaceholder('¿Qué regalo tienes en mente?');
        this.searchButton = page.getByRole('button', { name: /busqueda de productos/i });

        // Contenedor de resultados del autocomplete
        this.resultsContainer = page.locator('.results-container');

        // Sugerencias de categoría (links con clase result-category)
        this.categorySuggestions = page.locator('a.result-category');
        this.categoryNames = page.locator('a.result-category .category-name');

        // Sugerencias de producto (links con clase result-product)
        this.productSuggestions = page.locator('a.result-product');
        this.productNames = page.locator('a.result-product .product-name');

        // Página de resultados
        this.resultsCount = page.getByText(/\d+\s+productos?/i).first();
        this.sortDropdown = page.getByText(/Ordenar por:/i);
        this.sortButton = page.getByRole('button', { name: /Ordenar por:/i }).first();
        this.priceFilter = page.getByText(/^Precio$/).first();
        this.activeMenuCard = page.locator('.v-overlay--active .v-card').last();
        this.listingCards = page.locator('.d-flex.flex-column.ga-0.ga-md-1');
        this.productCards = page.locator('.v-img__img.v-img__img--cover:not(.v-img__img--preload)');
        this.resultProductNames = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');
        this.fallbackListingCards = page.locator(
            '[data-testid*="product" i], [class*="product-card" i], .v-card:has(.v-img), .v-card:has(.currency__container)'
        );
    }

    // --- Validaciones de la barra de búsqueda ---

    async isErrorPageVisible() {
        const notFoundVisible = await this.page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
        const badGatewayVisible = await this.page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
        return notFoundVisible || badGatewayVisible;
    }

    async recoverSearchInputIfNeeded() {
        if (await this.searchInput.isVisible().catch(() => false)) {
            return true;
        }

        for (let attempt = 0; attempt < 3; attempt++) {
            const onErrorPage = await this.isErrorPageVisible();
            const targetPath = onErrorPage ? catalogPath : '/';

            await this.page.goto(targetPath, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

            if (await this.searchInput.isVisible().catch(() => false)) {
                return true;
            }
        }

        return false;
    }

    async validateSearchBarVisible() {
        await this.recoverSearchInputIfNeeded();
        await expect(this.searchInput, 'El input de búsqueda no es visible').toBeVisible({ timeout: 10000 });
        await expect(this.searchInput, 'El input de búsqueda no está habilitado').toBeEnabled();
    }

    // --- Interacción con autocomplete ---

    async search(term) {
        await this.validateSearchBarVisible();
        await this.searchInput.click();
        await this.searchInput.fill('');
        await this.searchInput.pressSequentially(term, { delay: 80 });

        // Esperar a que aparezca al menos una sugerencia real (categoría o producto),
        // no solo el contenedor con el spinner "Buscando..."
        const appeared = await Promise.race([
            this.categorySuggestions.first().waitFor({ state: 'visible', timeout: 15000 }),
            this.productSuggestions.first().waitFor({ state: 'visible', timeout: 15000 }),
        ])
            .then(() => true)
            .catch(() => false);

        return appeared;
    }

    async validateAutocompleteVisible() {
        await expect(this.resultsContainer, 'El contenedor de autocomplete no es visible').toBeVisible({ timeout: 5000 });
    }

    async validateCategorySuggestions() {
        const count = await this.categorySuggestions.count();
        expect(count, 'No se encontraron sugerencias de categoría').toBeGreaterThan(0);
        console.log(`   Categorías encontradas: ${count}`);
    }

    async validateProductSuggestions() {
        const count = await this.productSuggestions.count();
        expect(count, 'No se encontraron sugerencias de producto').toBeGreaterThan(0);
        console.log(`   Productos encontrados: ${count}`);
    }

    async getFirstProductSuggestionName() {
        return await this.productNames.first().textContent();
    }

    async clickFirstProductSuggestion() {
        const name = await this.getFirstProductSuggestionName();
        await this.productSuggestions.first().click();
        return name?.trim();
    }

    // --- Validaciones de la página de resultados ---

    async validateResultsPageLoaded() {
        const hasVisibleCount = await this.resultsCount.isVisible({ timeout: 7000 }).catch(() => false);
        if (hasVisibleCount) {
            return;
        }

        await expect
            .poll(async () => {
                const [listingCount, productImageCount, productNameCount, fallbackCount] = await Promise.all([
                    this.listingCards.count().catch(() => 0),
                    this.productCards.count().catch(() => 0),
                    this.resultProductNames.count().catch(() => 0),
                    this.fallbackListingCards.count().catch(() => 0),
                ]);
                return Math.max(listingCount, productImageCount, productNameCount, fallbackCount);
            }, {
                timeout: 25000,
                message: 'No se muestra el conteo de resultados ni señales de tarjetas de listing',
            })
            .toBeGreaterThan(0);
    }

    async validateResultsCount(minExpected) {
        const count = await this.getResultsCountValue();
        expect(count, `Se esperaban al menos ${minExpected} resultado(s)`).toBeGreaterThanOrEqual(minExpected);
        console.log(`   Resultados: ${count} producto(s)`);
    }

    async getResultsCountValue() {
        await this.validateResultsPageLoaded();
        const hasVisibleCount = await this.resultsCount.isVisible().catch(() => false);
        if (!hasVisibleCount) {
            const [listingCount, productImageCount, productNameCount, fallbackCount] = await Promise.all([
                this.listingCards.count().catch(() => 0),
                this.productCards.count().catch(() => 0),
                this.resultProductNames.count().catch(() => 0),
                this.fallbackListingCards.count().catch(() => 0),
            ]);
            return Math.max(listingCount, productImageCount, productNameCount, fallbackCount);
        }

        const text = (await this.resultsCount.textContent({ timeout: 1000 }).catch(() => '')) || '';
        const parsed = Number((text.match(/\d+/) || [0])[0]);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    async validateSortAndFilterControls() {
        const sortControlVisible = await this.sortButton.isVisible().catch(() => false);
        if (sortControlVisible) {
            await expect(this.sortButton, 'El dropdown de ordenamiento no es visible').toBeVisible({ timeout: 5000 });
        } else {
            await expect(this.sortDropdown, 'El dropdown de ordenamiento no es visible').toBeVisible({ timeout: 5000 });
        }
        await expect(this.priceFilter, 'El filtro de precio no es visible').toBeVisible({ timeout: 5000 });
    }

    async validateProductNamesContainTerm(term, maxToCheck) {
        const count = await this.resultProductNames.count();
        const toCheck = Math.min(count, maxToCheck);
        for (let i = 0; i < toCheck; i++) {
            const name = await this.resultProductNames.nth(i).textContent();
            expect(
                name.toLowerCase(),
                `El producto "${name}" no contiene el término "${term}"`
            ).toContain(term.toLowerCase());
            console.log(`   ✅ "${name}" contiene "${term}"`);
        }
    }

    async collectListingSnapshot(maxToCheck = 8) {
        return this.listingCards.evaluateAll((cards, limit) => {
            function parseCardPrice(card) {
                const productPriceContainer =
                    card.querySelector('.currency__container.title-xs-semibold') ||
                    card.querySelector('.currency__container.text-red') ||
                    card.querySelector('.currency__container:not(.text-decoration-line-through)');

                if (!productPriceContainer) {
                    return null;
                }

                const integerParts = Array.from(productPriceContainer.querySelectorAll('.currency__integer'))
                    .map((node) => (node.textContent || '').trim())
                    .filter(Boolean);

                if (integerParts.length === 0) {
                    return null;
                }

                const parsed = Number(integerParts.join('').replace(/[^0-9]/g, ''));
                return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
            }

            const snapshot = [];
            for (const card of cards) {
                const name = (card.querySelector('.text-black-primary.text-truncate.text-ellipsis.body-1-regular')?.textContent || '').trim();
                const price = parseCardPrice(card);
                if (!name || !price) {
                    continue;
                }

                snapshot.push({ name, price });
                if (snapshot.length >= limit) {
                    break;
                }
            }

            return snapshot;
        }, maxToCheck);
    }

    async getTopListingPrices(maxToCheck = 8) {
        const snapshot = await this.collectListingSnapshot(maxToCheck);
        return snapshot.map((item) => item.price);
    }

    async getTopListingNames(maxToCheck = 8) {
        const snapshot = await this.collectListingSnapshot(maxToCheck);
        return snapshot.map((item) => item.name);
    }

    async applySortOption(optionLabel) {
        const trigger = (await this.sortButton.isVisible().catch(() => false)) ? this.sortButton : this.sortDropdown;
        await this.page.keyboard.press('Escape').catch(() => {});
        await trigger.click();

        await expect(this.activeMenuCard, 'El menú de ordenamiento no se abrió').toBeVisible({ timeout: 5000 });

        const option = this.activeMenuCard.getByRole('button', { name: new RegExp(optionLabel, 'i') }).first();
        await expect(option, `No se encontró la opción de ordenamiento "${optionLabel}"`).toBeVisible({ timeout: 10000 });
        await option.click();

        await this.page.waitForLoadState('networkidle').catch(() => {});
        await expect(trigger, `El botón de ordenamiento no reflejó la opción "${optionLabel}"`).toContainText(new RegExp(optionLabel, 'i'), { timeout: 10000 });
        await this.page.waitForTimeout(1200);
    }

    async waitForResultsCountChange(previousCount, timeout = 12000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            const current = await this.getResultsCountValue();
            if (current !== previousCount) {
                return current;
            }
            await this.page.waitForTimeout(300);
        }

        return this.getResultsCountValue();
    }

    async applyPriceFilterOption(optionLabel) {
        const previousCount = await this.getResultsCountValue();
        await this.page.keyboard.press('Escape').catch(() => {});
        await this.priceFilter.scrollIntoViewIfNeeded().catch(() => {});
        await this.priceFilter.click();

        await expect(this.activeMenuCard, 'El menú de filtro de precio no se abrió').toBeVisible({ timeout: 5000 });

        const optionLabelLocator = this.activeMenuCard.locator('label').filter({ hasText: optionLabel }).first();
        const optionInputLocator = this.activeMenuCard.locator(`input[aria-label="${optionLabel}"]`).first();

        if (await optionLabelLocator.isVisible().catch(() => false)) {
            await optionLabelLocator.click();
        } else if (await optionInputLocator.isVisible().catch(() => false)) {
            await optionInputLocator.check({ force: true });
        } else {
            throw new Error(`No se encontró la opción de precio "${optionLabel}" en el menú activo.`);
        }

        await this.page.waitForLoadState('networkidle').catch(() => {});
        return this.waitForResultsCountChange(previousCount);
    }

    async validatePricesSorted(order = 'asc', maxToCheck = 8) {
        const prices = await this.getTopListingPrices(maxToCheck);
        expect(prices.length, 'No se encontraron suficientes precios visibles para validar ordenamiento').toBeGreaterThan(2);

        for (let i = 1; i < prices.length; i++) {
            if (order === 'asc') {
                expect(prices[i], `La secuencia no está en ascendente en posición ${i}: ${prices.join(', ')}`).toBeGreaterThanOrEqual(prices[i - 1]);
            } else {
                expect(prices[i], `La secuencia no está en descendente en posición ${i}: ${prices.join(', ')}`).toBeLessThanOrEqual(prices[i - 1]);
            }
        }

        return prices;
    }

    async validateAllVisiblePricesAreAtMost(maxPrice, maxToCheck = 8) {
        const prices = await this.getTopListingPrices(maxToCheck);
        expect(prices.length, 'No se encontraron precios visibles para validar filtro').toBeGreaterThan(0);

        for (const price of prices) {
            expect(price, `El filtro de precio no se aplicó correctamente (precio encontrado: ${price}, límite: ${maxPrice})`).toBeLessThanOrEqual(maxPrice);
        }

        return prices;
    }
}

module.exports = { Search };
