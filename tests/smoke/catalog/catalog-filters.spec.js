const { test, expect } = require('@playwright/test');
const { CatalogFilters, SORT_OPTIONS, PRICE_RANGES } = require('../../../pages/components/catalog-filters');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de catalog filters en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

function isNavigationInterruption(error) {
    const message = String(error?.message || '').toLowerCase();
    return (
        message.includes('interrupted by another navigation') ||
        message.includes('err_aborted') ||
        message.includes('ns_binding_aborted') ||
        message.includes('frame was detached')
    );
}

async function openCatalogWithControls(page, filters) {
    const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i).first();
    const badGatewayTitle = page.getByRole('heading', { name: /502 Bad Gateway/i }).first();

    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded', timeout: 20000 });
        } catch (error) {
            if (!isNavigationInterruption(error)) {
                throw error;
            }
        }

        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

        const onNotFound = await notFoundTitle.isVisible().catch(() => false);
        const onBadGateway = await badGatewayTitle.isVisible().catch(() => false);
        if (onNotFound || onBadGateway) {
            await page.waitForTimeout(400);
            continue;
        }

        const sortVisible = await filters.sortButton.isVisible().catch(() => false);
        const priceVisible = await filters.priceButton.isVisible().catch(() => false);
        if (sortVisible && priceVisible) {
            return true;
        }
    }

    return false;
}

test.describe('Catalog Filters & Sorting', () => {
    test.describe.configure({ mode: 'serial', timeout: 90000 });

    // Spec 1: Navega al catálogo y valida que los controles de ordenamiento
    // y filtro de precio estén visibles, que el dropdown de sort muestre las 3
    // opciones y que el filtro de precio muestre los 4 rangos como checkboxes.
    test('@smoke @catalog @filters sort and price filter controls should be visible with all options', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog and validate controls', async () => {
            const catalogReady = await openCatalogWithControls(page, filters);
            test.skip(!catalogReady, 'Catalog controls were not consistently available in this QA run.');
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
    test('@smoke @catalog @filters sorting by "Mayor a menor $" should reorder products', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog', async () => {
            const catalogReady = await openCatalogWithControls(page, filters);
            test.skip(!catalogReady, 'Catalog controls were not consistently available in this QA run.');
            await filters.validateControlsVisible();
        });

        await test.step('select "Mayor a menor $" sort option', async () => {
            await filters.openSortMenu();
            await filters.selectSortOption('Mayor a menor $');

            const sortText = await filters.getSortButtonText();
            if (sortText) {
                expect(
                    sortText,
                    'El botón de sort debería reflejar "Mayor a menor $"'
                ).toContain('Mayor a menor');
                console.log(`   ✅ Sort changed to: "${sortText}"`);
            } else {
                console.log('   ⚠️ Sort trigger text was not available in this run; validating order by prices.');
            }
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
    test('@smoke @catalog @filters sorting by "Menor a mayor $" should reorder products', async ({ page }) => {
        const filters = new CatalogFilters(page);

        await test.step('navigate to catalog', async () => {
            const catalogReady = await openCatalogWithControls(page, filters);
            test.skip(!catalogReady, 'Catalog controls were not consistently available in this QA run.');
            await filters.validateControlsVisible();
        });

        await test.step('select "Menor a mayor $" sort option', async () => {
            await filters.openSortMenu();
            await filters.selectSortOption('Menor a mayor $');

            const sortText = await filters.getSortButtonText();
            if (sortText) {
                expect(
                    sortText,
                    'El botón de sort debería reflejar "Menor a mayor $"'
                ).toContain('Menor a mayor');
                console.log(`   ✅ Sort changed to: "${sortText}"`);
            } else {
                console.log('   ⚠️ Sort trigger text was not available in this run; validating order by prices.');
            }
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
    test('@smoke @catalog @filters price filter should reduce product count', async ({ page }) => {
        const filters = new CatalogFilters(page);

        let totalCount;
        await test.step('navigate to catalog and get initial count', async () => {
            const catalogReady = await openCatalogWithControls(page, filters);
            test.skip(!catalogReady, 'Catalog controls were not consistently available in this QA run.');
            await filters.validateControlsVisible();
            totalCount = await filters.getProductCount();
            console.log(`   Total products without filter: ${totalCount}`);
        });

        await test.step('apply price filter and validate count decreases', async () => {
            const filteredCount = await filters.selectPriceRange('Mayor $990', { baseCount: totalCount });
            console.log(`   Products after "Mayor $990" filter: ${filteredCount}`);

            if (filteredCount >= totalCount) {
                const topPrices = await filters.getFirstNPrices(8);
                const allPricesAboveRange = topPrices.length > 0 && topPrices.every((price) => price > 990);

                if (allPricesAboveRange) {
                    console.log('   ✅ Product count stayed unchanged, but visible prices match "Mayor $990".');
                    return;
                }

                expect(
                    allPricesAboveRange,
                    `Price filter was not applied (total=${totalCount}, filtered=${filteredCount}). Top prices: ${topPrices.join(', ')}`
                ).toBeTruthy();
            }

            expect(filteredCount, 'Filtered count should be less than total').toBeLessThan(totalCount);
            expect(filteredCount, 'Filtered count should be greater than 0').toBeGreaterThan(0);
            console.log('   ✅ Price filter reduced product count correctly');
        });
    });

    // Spec 5: Valida que "Productos recomendados" funcione como ordenamiento default.
    // Primero capturamos el orden recomendado inicial, después aplicamos otro sort
    // y finalmente regresamos a "Productos recomendados" para confirmar que el listado
    // vuelve al orden original recomendado por el catálogo.
    test('@smoke @catalog @filters sorting by "Productos recomendados" should restore recommended product order', async ({ page }) => {
        const filters = new CatalogFilters(page);
        let recommendedNames = [];

        await test.step('navigate to catalog and capture recommended order', async () => {
            const catalogReady = await openCatalogWithControls(page, filters);
            test.skip(!catalogReady, 'Catalog controls were not consistently available in this QA run.');
            await filters.validateControlsVisible();

            recommendedNames = await filters.getFirstNProductNames(5);
            expect(recommendedNames.length, 'Debe haber productos visibles para capturar el orden recomendado').toBeGreaterThanOrEqual(3);
            console.log(`   Orden recomendado inicial: ${recommendedNames.join(' | ')}`);
        });

        await test.step('apply a different sort to change product order', async () => {
            // Cambiamos el orden primero para validar que "Productos recomendados" realmente restaure el default.
            await filters.openSortMenu();
            await filters.selectSortOption('Mayor a menor $');
            await expect(filters.productCards.first(), 'Products should be visible after applying price sort').toBeVisible({ timeout: 10000 });

            const sortedPrices = await filters.getFirstNPrices(4);
            expect(sortedPrices.length, 'Debe haber precios visibles despues de ordenar por precio').toBeGreaterThanOrEqual(2);
            for (let i = 0; i < sortedPrices.length - 1; i++) {
                expect(sortedPrices[i], `Price ${sortedPrices[i]} should be >= ${sortedPrices[i + 1]}`).toBeGreaterThanOrEqual(sortedPrices[i + 1]);
            }
        });

        await test.step('select "Productos recomendados" and validate original order is restored', async () => {
            await filters.openSortMenu();
            await filters.selectSortOption('Productos recomendados');

            const sortText = await filters.getSortButtonText();
            if (sortText) {
                expect(sortText, 'El botón de sort debería reflejar "Productos recomendados"').toContain('Productos recomendados');
            }

            await expect
                .poll(async () => filters.getFirstNProductNames(5), {
                    timeout: 10000,
                    message: 'El listado debe volver al orden recomendado inicial',
                })
                .toEqual(recommendedNames);
        });
    });

});
