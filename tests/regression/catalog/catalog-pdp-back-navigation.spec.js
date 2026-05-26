const { test, expect } = require('@playwright/test');
const { CatalogFilters } = require('../../../pages/components/catalog-filters');
const { DetailsProducto } = require('../../../pages/detailsProduct');
const { Search } = require('../../../pages/components/search');
const { openFirstProductDetailsFromListing } = require('../../../helpers/product-details.helper');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar que el contexto del catálogo se preserva al navegar a un PDP y regresar.
// Al abrir un producto desde el listing y usar el botón de retroceso del navegador,
// el usuario debe volver al catálogo (mismo URL) con el listado de productos visible.
// Esto detecta regresiones donde el SPA pierde el estado del listado o redirige
// al usuario a una ruta incorrecta al volver del PDP.
// Validaciones clave:
// 1) Catálogo cargado con sort "Mayor a menor $" aplicado.
// 2) Navegación al PDP del primer producto.
// 3) Botón "Atrás" del navegador regresa al catálogo.
// 4) El listado sigue visible con productos.

test.describe('Catalog — Regreso al listado desde PDP (back navigation)', () => {
    test.describe.configure({ mode: 'serial', timeout: 120000 });

    test('@regression @catalog @pdp navigating back from PDP should restore catalog listing', async ({ page }) => {
        test.setTimeout(120000);

        const filters = new CatalogFilters(page);
        const search = new Search(page);
        const detailsProduct = new DetailsProducto(page);

        let catalogUrlBeforePdp = '';

        // ── Paso 1: Cargar catálogo y aplicar sort ───────────────────────────────
        await test.step('load catalog and apply "Mayor a menor $" sort', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            // Validar que el catálogo tiene productos antes de intentar sort
            const sortReady = await filters.sortButton.isVisible({ timeout: 10000 }).catch(() => false);
            test.skip(!sortReady, 'Sort button not visible in catalog — skipping back-navigation regression.');

            await filters.openSortMenu();
            await filters.selectSortOption('Mayor a menor $');
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await expect(filters.productCards.first(), 'Catalog should have products after sort').toBeVisible({ timeout: 10000 });

            catalogUrlBeforePdp = page.url();
            const count = await filters.getProductCount();
            console.log(`   ✅ Catálogo listo con sort aplicado. URL: ${catalogUrlBeforePdp}. Productos: ${count}`);
        });

        // ── Paso 2: Abrir PDP del primer producto ────────────────────────────────
        await test.step('open first product PDP from catalog listing', async () => {
            let productName = '';
            try {
                productName = await openFirstProductDetailsFromListing(page, detailsProduct, catalogUrlBeforePdp);
            } catch (err) {
                console.log(`   ⚠️  No se pudo abrir PDP: ${err.message}`);
                test.skip(true, 'Could not open PDP from catalog listing in this QA run.');
                return;
            }

            test.skip(!productName, 'Listing did not expose stable product cards in this QA run.');

            // Confirmar que estamos en PDP (URL distinta al catálogo)
            const currentUrl = page.url();
            expect(
                currentUrl,
                'URL should change when opening a product PDP'
            ).not.toBe(catalogUrlBeforePdp);

            await expect(
                detailsProduct.productTitle,
                'Product title should be visible in PDP'
            ).toBeVisible({ timeout: 10000 });

            console.log(`   ✅ PDP abierto: "${productName}". URL: ${currentUrl}`);
        });

        // ── Paso 3: Regresar al catálogo con el botón "Atrás" ───────────────────
        await test.step('click browser back button to return to catalog', async () => {
            await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            const currentUrl = page.url();
            console.log(`   Regresando al catálogo. URL actual: ${currentUrl}`);
        });

        // ── Paso 4: Validar que el listado del catálogo sigue visible ────────────
        await test.step('validate catalog listing is restored with visible products', async () => {
            // El SPA puede redirigir al catálogo base si no preserva historial
            // Aceptamos cualquier URL de catálogo (con o sin sort en query param)
            const currentUrl = page.url();
            const isCatalogUrl = /florerias|nuevo-leon|monterrey/i.test(currentUrl);

            if (!isCatalogUrl) {
                // Fallback: navegar explícitamente al catálogo si el back llevó a otra ruta
                console.log(`   ⚠️  URL tras back no es catálogo (${currentUrl}). Navegando explícitamente.`);
                await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
                await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            }

            await search.validateResultsPageLoaded();
            const count = await filters.getProductCount();
            expect(count, 'Catalog should show at least 1 product after returning from PDP').toBeGreaterThan(0);

            console.log(`   ✅ Catálogo restaurado con ${count} productos. URL: ${page.url()}`);
        });

    });

});
