const { test, expect } = require('@playwright/test');
const { CatalogFilters, SORT_OPTIONS, PRICE_RANGES } = require('../../pages/components/catalog-filters');
const { catalogPath } = require('../../helpers/routes.helper');

test.describe('Catalog Filters & Sorting', () => {

    // Spec 1: Navega al catálogo y valida que los controles de ordenamiento
    // y filtro de precio estén visibles, que el dropdown de sort muestre las 3
    // opciones y que el filtro de precio muestre los 4 rangos como checkboxes.
    test('@smoke sort and price filter controls should be visible with all options', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog and validate controls', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await filters.validateControlsVisible();

            const count = await filters.getProductCount();
            expect(count, 'Debe haber productos en el listado').toBeGreaterThan(0);
            console.log(`✅ Controls visible. ${count} products in catalog.`);
        });

        await test.step('open sort menu and validate all options', async () => {
            await filters.openSortMenu();
            await filters.validateSortOptionsVisible();
            console.log(`   ✅ Sort menu shows ${SORT_OPTIONS.length} options: ${SORT_OPTIONS.join(', ')}`);
            await page.keyboard.press('Escape');
        });

        await test.step('open price filter and validate all ranges', async () => {
            await filters.openPriceFilter();
            await filters.validatePriceRangesVisible();
            console.log(`   ✅ Price filter shows ${PRICE_RANGES.length} ranges: ${PRICE_RANGES.join(', ')}`);
            await page.keyboard.press('Escape');
        });
    });

    // Spec 2: Selecciona "Mayor a menor $" y valida que el botón de sort refleje
    // la selección y que los primeros productos estén ordenados de mayor a menor precio.
    test('@smoke sorting by "Mayor a menor $" should reorder products', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await filters.validateControlsVisible();
        });

        await test.step('select "Mayor a menor $" sort option', async () => {
            await filters.openSortMenu();
            await filters.selectSortOption('Mayor a menor $');

            const sortText = await filters.getSortButtonText();
            expect(
                sortText,
                'El botón de sort debería reflejar "Mayor a menor $"'
            ).toContain('Mayor a menor');
            console.log(`   ✅ Sort changed to: "${sortText}"`);
        });

        await test.step('validate products are sorted descending by price', async () => {
            await expect(filters.productCards.first(), 'Products should be visible').toBeVisible({ timeout: 10000 });
            const prices = await filters.getFirstNPrices(4);
            console.log(`   Prices (first 4): ${prices.join(', ')}`);

            expect(prices.length, 'Debe haber al menos 2 precios para comparar').toBeGreaterThanOrEqual(2);

            for (let i = 0; i < prices.length - 1; i++) {
                expect(
                    prices[i],
                    `Price ${prices[i]} should be >= ${prices[i + 1]} (descending order)`
                ).toBeGreaterThanOrEqual(prices[i + 1]);
            }
            console.log('   ✅ Products are sorted from highest to lowest price');
        });
    });

    // Spec 3: Selecciona "Menor a mayor $" y valida que los primeros productos
    // estén ordenados de menor a mayor precio.
    test('@smoke sorting by "Menor a mayor $" should reorder products', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await filters.validateControlsVisible();
        });

        await test.step('select "Menor a mayor $" sort option', async () => {
            await filters.openSortMenu();
            await filters.selectSortOption('Menor a mayor $');

            const sortText = await filters.getSortButtonText();
            expect(
                sortText,
                'El botón de sort debería reflejar "Menor a mayor $"'
            ).toContain('Menor a mayor');
            console.log(`   ✅ Sort changed to: "${sortText}"`);
        });

        await test.step('validate products are sorted ascending by price', async () => {
            await expect(filters.productCards.first(), 'Products should be visible').toBeVisible({ timeout: 10000 });
            const prices = await filters.getFirstNPrices(4);
            console.log(`   Prices (first 4): ${prices.join(', ')}`);

            expect(prices.length, 'Debe haber al menos 2 precios para comparar').toBeGreaterThanOrEqual(2);

            for (let i = 0; i < prices.length - 1; i++) {
                expect(
                    prices[i],
                    `Price ${prices[i]} should be <= ${prices[i + 1]} (ascending order)`
                ).toBeLessThanOrEqual(prices[i + 1]);
            }
            console.log('   ✅ Products are sorted from lowest to highest price');
        });
    });

    // Spec 4: Aplica un filtro de precio y valida que el conteo de productos
    // disminuya respecto al total sin filtro.
    test('@smoke price filter should reduce product count', async ({ page }) => {
        const filters = new CatalogFilters(page);

        let totalCount;
        await test.step('navigate to catalog and get initial count', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await filters.validateControlsVisible();
            totalCount = await filters.getProductCount();
            console.log(`   Total products without filter: ${totalCount}`);
        });

        await test.step('apply price filter and validate count decreases', async () => {
            await filters.openPriceFilter();
            await filters.selectPriceRange('Mayor $990');

            const filteredCount = await filters.getProductCount();
            console.log(`   Products after "Mayor $990" filter: ${filteredCount}`);

            expect(filteredCount, 'Filtered count should be less than total').toBeLessThan(totalCount);
            expect(filteredCount, 'Filtered count should be greater than 0').toBeGreaterThan(0);
            console.log('   ✅ Price filter reduced product count correctly');
        });
    });

});
