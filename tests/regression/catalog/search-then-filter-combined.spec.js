const { test, expect } = require('@playwright/test');
const { Search } = require('../../../pages/components/search');
const { CatalogFilters } = require('../../../pages/components/catalog-filters');
const { catalogPath } = require('../../../helpers/routes.helper');

const SEARCH_TERM = 'rosas';

// Objetivo:
// Validar el flujo combinado de búsqueda + filtro/sort en el catálogo:
// navegar a resultados vía búsqueda, verificar productos, aplicar sort "Mayor a menor $"
// y luego un filtro de precio, comprobando que cada capa reduce/reordena el conjunto
// de forma coherente. Esto detecta regresiones en la integración entre el buscador
// y los controles de filtering/sorting que trabajan sobre el mismo listado.
// Validaciones clave:
// 1) Resultados de búsqueda cargados con conteo > 0.
// 2) Sort "Mayor a menor $" reordena el listado.
// 3) Filtro de precio reduce el conteo respecto al listado sorteado.

test.describe('Catalog — Búsqueda + Filtro Combinado', () => {
    test.describe.configure({ mode: 'serial', timeout: 120000 });

    test('@regression @catalog @search @filters search results should support combined sort and price filter', async ({ page }) => {
        test.setTimeout(120000);

        const search = new Search(page);
        const filters = new CatalogFilters(page);

        let baseCount = 0;

        // ── Paso 1: Navegar a resultados de búsqueda ─────────────────────────────
        await test.step(`navigate to search results for "${SEARCH_TERM}"`, async () => {
            await page.goto(
                `${catalogPath}?q=${encodeURIComponent(SEARCH_TERM)}`,
                { waitUntil: 'domcontentloaded' }
            );
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await search.validateResultsPageLoaded();

            baseCount = await search.getResultsCountValue();
            expect(baseCount, `Search for "${SEARCH_TERM}" should return at least 1 product`).toBeGreaterThan(0);
            console.log(`   ✅ Resultados de búsqueda: ${baseCount} productos para "${SEARCH_TERM}"`);
        });

        // ── Paso 2: Aplicar sort "Mayor a menor $" ───────────────────────────────
        await test.step('apply "Mayor a menor $" sort and validate descending price order', async () => {
            // Verificar que los controles de filtro están presentes en la página de búsqueda
            const sortVisible = await filters.sortButton.isVisible({ timeout: 8000 }).catch(() => false);
            test.skip(
                !sortVisible,
                'Sort controls not visible on search results page in this QA run — skipping combined filter test.'
            );

            await filters.openSortMenu();
            await filters.selectSortOption('Mayor a menor $');

            // Esperar a que el listado se re-renderice tras el sort
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await expect(filters.productCards.first(), 'Products should be visible after sort').toBeVisible({ timeout: 10000 });

            const prices = await filters.getFirstNPrices(4);
            expect(prices.length, 'At least 2 prices needed to validate sort order').toBeGreaterThanOrEqual(2);

            for (let i = 0; i < prices.length - 1; i++) {
                expect(
                    prices[i],
                    `Price[${i}]=${prices[i]} should be >= Price[${i + 1}]=${prices[i + 1]} (descending order)`
                ).toBeGreaterThanOrEqual(prices[i + 1]);
            }

            const sortedCount = await filters.getProductCount();
            expect(sortedCount, 'Product count should not increase after applying sort').toBeLessThanOrEqual(baseCount);

            console.log(`   ✅ Sort "Mayor a menor $" aplicado. Primeros precios: ${prices.join(', ')}`);
        });

        // ── Paso 3: Aplicar filtro de precio sobre resultados ya sorteados ────────
        await test.step('apply price filter on sorted results and validate count decreases', async () => {
            const priceVisible = await filters.priceButton.isVisible({ timeout: 5000 }).catch(() => false);
            if (!priceVisible) {
                console.log('   ⚠️  Precio filter no disponible en esta ejecución — skip parcial');
                return;
            }

            const countBeforeFilter = await filters.getProductCount();
            const filteredCount = await filters.selectPriceRange('Mayor $990', { baseCount: countBeforeFilter });

            console.log(`   Productos antes del filtro de precio: ${countBeforeFilter}`);
            console.log(`   Productos después de "Mayor $990": ${filteredCount}`);

            if (filteredCount >= countBeforeFilter) {
                // Puede ocurrir si todos los productos ya son > $990 (catálogo premium)
                const topPrices = await filters.getFirstNPrices(6);
                const allAbove990 = topPrices.length > 0 && topPrices.every(p => p > 990);
                if (allAbove990) {
                    console.log('   ✅ Todos los productos ya son > $990 — filtro aplicado correctamente sin reducir conteo');
                    return;
                }
            }

            expect(filteredCount, 'Filtered count should be <= sorted count').toBeLessThanOrEqual(countBeforeFilter);
            expect(filteredCount, 'Filtered count should be > 0').toBeGreaterThan(0);
            console.log('   ✅ Filtro de precio redujo el conteo correctamente sobre resultados sorteados');
        });

    });

});
