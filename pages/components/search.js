const { expect } = require('@playwright/test');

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
        this.resultsCount = page.getByText(/^\d+ productos?$/);
        this.sortDropdown = page.getByText(/Ordenar por:/i);
        this.priceFilter = page.getByText(/^Precio$/).first();
        this.productCards = page.locator('.v-img__img.v-img__img--cover:not(.v-img__img--preload)');
        this.resultProductNames = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular');
    }

    // --- Validaciones de la barra de búsqueda ---

    async validateSearchBarVisible() {
        await expect(this.searchInput, 'El input de búsqueda no es visible').toBeVisible({ timeout: 10000 });
        await expect(this.searchInput, 'El input de búsqueda no está habilitado').toBeEnabled();
    }

    // --- Interacción con autocomplete ---

    async search(term) {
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
        await expect(this.resultsCount, 'No se muestra el conteo de resultados').toBeVisible({ timeout: 15000 });
    }

    async validateResultsCount(minExpected) {
        const text = await this.resultsCount.textContent();
        const count = parseInt(text, 10);
        expect(count, `Se esperaban al menos ${minExpected} resultado(s)`).toBeGreaterThanOrEqual(minExpected);
        console.log(`   Resultados: ${count} producto(s)`);
    }

    async validateSortAndFilterControls() {
        await expect(this.sortDropdown, 'El dropdown de ordenamiento no es visible').toBeVisible({ timeout: 5000 });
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
}

module.exports = { Search };
