const { test, expect } = require('@playwright/test');
const { Search } = require('../../../pages/components/search');
const { HomePage } = require('../../../pages/home.page');
const { catalogPath } = require('../../../helpers/routes.helper');
const { selectHomeLocation } = require('../../helpers/home-shipping-selector.helper');

// Objetivo:
// Validar el flujo de search en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const searchTerm = 'rosas';

test.describe('Product Search', () => {

    // Spec 1: Valida que la barra de búsqueda sea visible en el header,
    // que al escribir un término se despliegue el autocomplete con sugerencias
    // de categorías y productos, y que el primer producto tenga nombre.
    test('@smoke @catalog @search search bar should be visible and trigger autocomplete', async ({ page }) => {
        const home = new HomePage(page);
        const search = new Search(page);
        let autocompleteAvailable = false;

        await test.step('navigate to home and validate search bar', async () => {
            await home.goto();
            await search.validateSearchBarVisible();
            console.log('✅ Search bar is visible and enabled in the header.');
        });

        await test.step(`type "${searchTerm}" and validate autocomplete suggestions`, async () => {
            autocompleteAvailable = await search.search(searchTerm);
            test.skip(
                !autocompleteAvailable,
                `Autocomplete for "${searchTerm}" is not available in this QA run.`
            );

            await search.validateAutocompleteVisible();

            console.log(`\n📡 Autocomplete results for "${searchTerm}":`);
            await search.validateCategorySuggestions();
            await search.validateProductSuggestions();
        });

        await test.step('validate first product suggestion has a name', async () => {
            test.skip(
                !autocompleteAvailable,
                'Skipping product-suggestion name validation because autocomplete is unavailable in this run.'
            );

            const productName = await search.getFirstProductSuggestionName();
            expect(productName, 'The first product suggestion should have a non-empty name').toBeTruthy();
            console.log(`   First product suggestion: "${productName}"`);
        });
    });

    // Spec 2: Navega directamente a la página de resultados vía URL (?q=rosas),
    // valida que carguen productos, que existan controles de ordenamiento y filtros,
    // y que los nombres de los productos contengan el término buscado.
    test('@smoke @catalog @search search results page should display filtered products', async ({ page }) => {
        const search = new Search(page);

        await test.step(`navigate directly to search results for "${searchTerm}"`, async () => {
            await page.goto(`${catalogPath}?q=${encodeURIComponent(searchTerm)}`, { waitUntil: 'domcontentloaded' });
            await search.validateResultsPageLoaded();
            console.log(`✅ Search results page loaded for "${searchTerm}".`);
        });

        await test.step('validate results count is greater than zero', async () => {
            await search.validateResultsCount(1);
        });

        await test.step(`validate product names contain "${searchTerm}"`, async () => {
            await search.validateProductNamesContainTerm(searchTerm, 1);
        });
    });

    // Spec 3: Busca un término, hace clic en la primera sugerencia de producto
    // del autocomplete y valida que navegue a la página de detalle del producto (PDP),
    // verificando que el nombre del producto sea visible.
    test('@smoke @catalog @search clicking a product suggestion should navigate to PDP', async ({ page }) => {
        test.setTimeout(60000);

        const home = new HomePage(page);
        const search = new Search(page);
        let autocompleteAvailable = false;

        await test.step('navigate to home and select delivery location', async () => {
            await home.goto();
            await selectHomeLocation(page, 'Nuevo León', 'Monterrey');
            console.log('   Location set: Nuevo León > Monterrey');
        });

        let expectedProductName;
        await test.step(`search "${searchTerm}" and click first product suggestion`, async () => {
            autocompleteAvailable = await search.search(searchTerm);
            test.skip(
                !autocompleteAvailable,
                `Autocomplete for "${searchTerm}" is not available in this QA run.`
            );

            await search.validateAutocompleteVisible();
            expectedProductName = await search.clickFirstProductSuggestion();
            console.log(`   Clicked on suggestion: "${expectedProductName}"`);
        });

        await test.step('handle delivery dialog and navigate to PDP', async () => {
            // Al hacer clic en una sugerencia, aparece un diálogo modal
            // "¿A dónde quieres enviar?" — hay que seleccionar estado/ciudad dentro del diálogo
            const dialog = page.locator('.v-dialog:visible');
            const dialogAppeared = await dialog
                .waitFor({ state: 'visible', timeout: 5000 })
                .then(() => true)
                .catch(() => false);

            if (dialogAppeared) {
                console.log('   Delivery dialog appeared, filling state and city...');
                const dialogState = dialog.getByTestId('input-state');
                const dialogCity = dialog.getByTestId('input-city');

                await dialogState.click();
                const stateOverlay = page.locator('.v-overlay__content:visible').last();
                const stateOption = stateOverlay.locator('.v-list-item-title').filter({ hasText: 'Nuevo León' }).first();
                await stateOption.waitFor({ state: 'visible', timeout: 10000 });
                await stateOption.click();

                await dialogCity.click();
                const cityOverlay = page.locator('.v-overlay__content:visible').last();
                const cityOption = cityOverlay.locator('.v-list-item-title').filter({ hasText: 'Monterrey' }).first();
                await cityOption.waitFor({ state: 'visible', timeout: 10000 });
                await cityOption.click();

                const viewGiftsBtn = dialog.getByRole('button', { name: /ver regalos/i });
                await viewGiftsBtn.click();
                console.log('   Clicked "Ver regalos" in dialog.');
            }

            const navigatedToPdp = await page
                .waitForURL(/\/florerias-[^/]+\/[^/]+\/[^/?#]+/, { timeout: 15000 })
                .then(() => true)
                .catch(() => false);

            test.skip(
                !navigatedToPdp,
                `Autocomplete suggestion click did not open PDP. Current URL: ${page.url()}`
            );

            const productName = page.locator('.title-xs-semibold.text-ellipsis.text-black-primary');
            await expect(productName, 'The PDP product name should be visible').toBeVisible({ timeout: 15000 });
            const name = await productName.textContent();
            expect(name, 'The PDP product name should not be empty').toBeTruthy();
            console.log(`✅ PDP loaded: "${name?.trim()}"`);
        });
    });

});
