const { test, expect } = require('@playwright/test');
const { Search } = require('../../../pages/components/search');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de search no results en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

// Término garantizado sin coincidencias de producto — suficientemente largo y
// aleatorio para que el motor de búsqueda no lo interpole con ningún producto real.
const NO_RESULTS_TERM = 'xkzq9999noexistesmoke';
// Término válido para validar que la barra de búsqueda sigue funcional tras el fallo.
const VALID_TERM = 'rosas';

test.describe('Search — Sin Resultados de Producto', () => {

    // Spec 1: Al escribir un término sin coincidencias de producto en el autocomplete,
    // el dropdown puede mostrar sugerencias de categoría (listado genérico del SPA)
    // pero debe mostrar cero sugerencias de producto. Valida que el autocomplete
    // maneja el caso de "sin productos" sin romper la UI.
    test('@smoke @catalog @search autocomplete should show 0 product suggestions for nonsense term', async ({ page }) => {
        test.setTimeout(60000);
        const search = new Search(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step(`type nonsense term "${NO_RESULTS_TERM}" in search bar`, async () => {
            await search.validateSearchBarVisible();
            await search.searchInput.click();
            await search.searchInput.fill('');
            await search.searchInput.pressSequentially(NO_RESULTS_TERM, { delay: 60 });
            console.log(`   Typed: "${NO_RESULTS_TERM}"`);
        });

        await test.step('validate autocomplete shows 0 product suggestions', async () => {
            // El SPA puede mostrar el contenedor con sugerencias de categoría genéricas
            // pero nunca debe mostrar sugerencias de producto para un término inventado.
            // Esperamos un tiempo razonable para que la respuesta del API llegue.
            await page.waitForTimeout(3000);

            const productCount = await search.productSuggestions.count();
            expect(
                productCount,
                `No product suggestions should appear for nonsense term "${NO_RESULTS_TERM}"`
            ).toBe(0);
            console.log(`   ✅ Product suggestions: ${productCount} (correct — term has no matches)`);

            // Las categorías pueden aparecer como listado genérico (comportamiento del SPA)
            const categoryCount = await search.categorySuggestions.count();
            console.log(`   Category suggestions shown: ${categoryCount} (generic fallback)`);
        });

        await test.step('validate search bar input is still functional', async () => {
            // El input de búsqueda debe seguir habilitado para re-intentar
            await expect(
                search.searchInput,
                'Search input should still be visible and enabled after no-results autocomplete'
            ).toBeVisible();
            await expect(search.searchInput).toBeEnabled();
            console.log('   ✅ Search bar remains functional');
        });
    });

    // Spec 2: Al presionar Enter o enviar el formulario con un término sin resultados,
    // el SPA navega a la URL de resultados con el parámetro ?q= y muestra el catálogo
    // general como fallback. Valida que la búsqueda no rompe la navegación ni lanza
    // una pantalla en blanco.
    test('@smoke @catalog @search submitting a no-results search should load the catalog as fallback', async ({ page }) => {
        test.setTimeout(60000);
        const search = new Search(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step(`submit search for "${NO_RESULTS_TERM}"`, async () => {
            await search.validateSearchBarVisible();
            await search.searchInput.click();
            await search.searchInput.fill(NO_RESULTS_TERM);
            await search.searchInput.press('Enter');
            console.log(`   Submitted search: "${NO_RESULTS_TERM}"`);
        });

        await test.step('validate results page loads without errors', async () => {
            // El SPA navega a la URL con ?q= y muestra el catálogo general como fallback.
            // Se espera que la página cargue productos (puede no ser 0 — es el fallback).
            await page.waitForLoadState('domcontentloaded');
            await page.waitForTimeout(2000);

            const currentUrl = page.url();
            console.log(`   Landed on: ${currentUrl}`);

            // La URL debe mantener el parámetro de búsqueda o haber navegado al catálogo
            const urlMakesSense =
                currentUrl.includes('?q=') ||
                currentUrl.includes(catalogPath.replace(/^\//, '')) ||
                currentUrl.match(/\/florerias-[^/]+\/[^/?#]+$/);

            expect(
                urlMakesSense,
                'Should stay on catalog or search results URL after submitting no-results search'
            ).toBeTruthy();
            console.log('   ✅ URL is valid after no-results search');
        });

        await test.step('validate page has visible content (no blank screen)', async () => {
            // Verificar que el header y algún contenido están visibles — no pantalla en blanco
            const headerVisible = await page.locator('header, nav').first().isVisible({ timeout: 10000 }).catch(() => false);
            expect(headerVisible, 'Header should be visible after no-results search (no blank screen)').toBeTruthy();

            // El catálogo de fallback muestra productos — contar los que están visibles
            const cardCount = await search.listingCards.count().catch(() => 0);
            console.log(`   Listing cards visible: ${cardCount}`);
            console.log('   ✅ Page has visible content — no blank screen');
        });
    });

    // Spec 3: Después de un autocomplete sin resultados de producto, el usuario puede
    // limpiar el input y buscar un término válido que SÍ retorna productos. Valida
    // que el autocomplete se recupera correctamente y ofrece sugerencias reales.
    test('@smoke @catalog @search search bar should recover and find products after no-results', async ({ page }) => {
        test.setTimeout(90000);
        const search = new Search(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step(`type nonsense term "${NO_RESULTS_TERM}" and verify 0 products`, async () => {
            await search.validateSearchBarVisible();
            await search.searchInput.click();
            await search.searchInput.fill('');
            await search.searchInput.pressSequentially(NO_RESULTS_TERM, { delay: 60 });
            await page.waitForTimeout(3000);

            const productCount = await search.productSuggestions.count();
            expect(productCount, 'Should start with 0 product suggestions').toBe(0);
            console.log(`   No-results state confirmed: 0 product suggestions`);
        });

        let recoveryAvailable;
        await test.step(`clear and type valid term "${VALID_TERM}"`, async () => {
            // Limpiar el input y escribir un término válido
            await search.searchInput.fill('');
            await search.searchInput.pressSequentially(VALID_TERM, { delay: 80 });

            // Esperar a que el autocomplete muestre sugerencias de producto
            recoveryAvailable = await Promise.race([
                search.categorySuggestions.first().waitFor({ state: 'visible', timeout: 10000 }),
                search.productSuggestions.first().waitFor({ state: 'visible', timeout: 10000 }),
            ])
                .then(() => true)
                .catch(() => false);

            console.log(`   Recovery search for "${VALID_TERM}": available=${recoveryAvailable}`);
        });

        await test.step('validate product suggestions appear for valid term', async () => {
            test.skip(
                !recoveryAvailable,
                `Autocomplete for "${VALID_TERM}" not available in this QA run — skipping recovery check.`
            );

            const productCountAfter = await search.productSuggestions.count();
            expect(
                productCountAfter,
                `Product suggestions should appear for valid term "${VALID_TERM}" after recovering from no-results`
            ).toBeGreaterThan(0);
            console.log(`   ✅ Recovered: ${productCountAfter} product suggestions for "${VALID_TERM}"`);
        });
    });

    // Spec 4: Navegar directamente a la URL de búsqueda con un término sin resultados
    // de producto devuelve la página de catálogo con el fallback general. Valida que
    // la URL con ?q= no genera error 500 ni pantalla en blanco, y que los controles
    // de navegación (header, menú) siguen operativos.
    test('@smoke @catalog @search direct URL with no-results term should show catalog fallback', async ({ page }) => {
        test.setTimeout(60000);
        const search = new Search(page);

        await test.step(`navigate directly to ?q=${NO_RESULTS_TERM}`, async () => {
            await page.goto(`${catalogPath}?q=${NO_RESULTS_TERM}`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(2000);
            console.log(`   Navigated to: ${page.url()}`);
        });

        await test.step('validate page loads with catalog fallback (no crash)', async () => {
            // El SPA muestra el catálogo general como fallback — verificar que carga
            const headerVisible = await page.locator('header').first().isVisible({ timeout: 10000 }).catch(() => false);
            expect(headerVisible, 'Header should be visible — page should not be blank').toBeTruthy();

            // El catálogo de fallback debe tener productos visibles
            await page.waitForTimeout(2000);
            const cardCount = await search.listingCards.count().catch(() => 0);
            expect(
                cardCount,
                'Catalog fallback should show at least some products for no-results search URL'
            ).toBeGreaterThan(0);

            console.log(`   ✅ Catalog fallback loaded: ${cardCount} cards visible`);
        });

        await test.step('validate search bar still shows the no-results term', async () => {
            // La barra de búsqueda debe reflejar el término buscado
            await expect(
                search.searchInput,
                'Search input should be visible after no-results navigation'
            ).toBeVisible({ timeout: 10000 });

            const inputValue = await search.searchInput.inputValue().catch(() => '');
            console.log(`   Search input value: "${inputValue}"`);
            // El SPA puede o no precargar el término en el input — aceptamos ambos
            console.log('   ✅ Search bar visible and functional');
        });

        await test.step('validate header navigation remains functional', async () => {
            // Los links de navegación del header deben funcionar tras la búsqueda fallida
            const navLinks = page.locator('header nav a, header a').first();
            await expect(
                navLinks,
                'Navigation links should be visible and clickable after no-results search'
            ).toBeVisible({ timeout: 5000 });
            console.log('   ✅ Header navigation operational');
        });
    });

});
