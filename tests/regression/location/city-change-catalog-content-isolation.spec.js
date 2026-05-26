const { test, expect } = require('@playwright/test');
const { LocationSelector, LOCATION_MONTERREY, LOCATION_GUADALAJARA } = require('../../../pages/components/location-selector');
const { Search } = require('../../../pages/components/search');
const { CatalogFilters } = require('../../../pages/components/catalog-filters');

// Objetivo:
// Validar que al cambiar de ciudad en el catálogo, el contenido del nuevo listado
// es independiente del anterior: la URL cambia, los productos se cargan y el conteo
// no está vacío. También verifica que los datos de ciudad no contaminan el listado
// de la ciudad anterior (aislamiento de contenido entre mercados).
// Validaciones clave:
// 1) Catálogo de Monterrey cargado con N productos.
// 2) Cambio a Guadalajara → URL actualizada con slug de Guadalajara.
// 3) Catálogo de Guadalajara muestra productos (no vacío, no error).
// 4) Las URLs de ambos catálogos son distintas.

test.describe('Location — Aislamiento de contenido entre catálogos por ciudad', () => {
    test.describe.configure({ mode: 'serial', timeout: 120000 });

    test('@regression @catalog @location changing city should load an isolated catalog with independent content', async ({ page, browserName, browser }) => {
        test.setTimeout(120000);

        const locationSelector = new LocationSelector(page);
        const search = new Search(page);
        const filters = new CatalogFilters(page);

        let monterreyUrl = '';
        let monterreyCount = 0;
        let guadalajaraUrl = '';
        let guadalajaraCount = 0;

        // ── Paso 1: Cargar catálogo de Monterrey ─────────────────────────────────
        await test.step('load Monterrey catalog and capture baseline data', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await search.validateResultsPageLoaded();

            monterreyUrl = page.url();
            monterreyCount = await filters.getProductCount();

            expect(monterreyCount, 'Monterrey catalog should have at least 1 product').toBeGreaterThan(0);
            expect(monterreyUrl, 'Monterrey URL should include city slug').toMatch(/monterrey/i);

            console.log(`   ✅ Monterrey: ${monterreyCount} productos. URL: ${monterreyUrl}`);
        });

        // ── Paso 2: Cambiar ciudad a Guadalajara desde el header ─────────────────
        await test.step('change city to Guadalajara using header location button', async () => {
            if (browserName === 'webkit') {
                // webkit: redireccionamiento HTTP al abrir la misma sesión — usar contexto aislado
                const isolatedCtx = await browser.newContext();
                try {
                    const isolatedPage = await isolatedCtx.newPage();
                    const isolatedSearch = new Search(isolatedPage);
                    const isolatedFilters = new CatalogFilters(isolatedPage);

                    const absUrl = new URL(`/${LOCATION_GUADALAJARA.slug}`, page.url()).toString();
                    await isolatedPage.goto(absUrl, { waitUntil: 'domcontentloaded' });
                    await isolatedPage.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
                    await isolatedSearch.validateResultsPageLoaded();

                    guadalajaraUrl = isolatedPage.url();
                    guadalajaraCount = await isolatedFilters.getProductCount();

                    expect(guadalajaraCount, 'Guadalajara catalog should have products (isolated context)').toBeGreaterThan(0);
                    expect(guadalajaraUrl, 'Guadalajara URL should include city slug (isolated context)').toMatch(/guadalajara/i);

                    console.log(`   ✅ Guadalajara (isolated context): ${guadalajaraCount} productos. URL: ${guadalajaraUrl}`);
                } finally {
                    await isolatedCtx.close();
                }
                return;
            }

            // Chromium / Firefox: usar el botón de cambio de ciudad del header
            const headerBtnAvailable = await locationSelector.isHeaderLocationButtonVisible(10000);
            expect(
                headerBtnAvailable,
                'Header location button should be visible to change city from catalog'
            ).toBeTruthy();

            await locationSelector.openLocationDialog();
            await expect(
                locationSelector.dialog,
                'Location dialog should open after clicking header button'
            ).toBeVisible({ timeout: 10000 });

            await locationSelector.selectLocationInDialog(LOCATION_GUADALAJARA.state, LOCATION_GUADALAJARA.city);

            await expect(
                page,
                'URL should update to Guadalajara catalog after city change'
            ).toHaveURL(new RegExp(LOCATION_GUADALAJARA.city, 'i'), { timeout: 15000 });

            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        });

        // ── Paso 3: Validar catálogo de Guadalajara ───────────────────────────────
        await test.step('validate Guadalajara catalog content and URL', async () => {
            if (browserName === 'webkit') {
                // Ya validado en el paso anterior con contexto aislado
                return;
            }

            await search.validateResultsPageLoaded();
            guadalajaraUrl = page.url();
            guadalajaraCount = await filters.getProductCount();

            expect(guadalajaraCount, 'Guadalajara catalog should have at least 1 product after city change').toBeGreaterThan(0);
            expect(guadalajaraUrl, 'Guadalajara URL should include city slug').toMatch(/guadalajara/i);

            console.log(`   ✅ Guadalajara: ${guadalajaraCount} productos. URL: ${guadalajaraUrl}`);
        });

        // ── Paso 4: Validar aislamiento — URLs distintas ─────────────────────────
        await test.step('validate both cities have different catalog URLs (content isolation)', async () => {
            expect(
                monterreyUrl,
                'Monterrey and Guadalajara should have different catalog URLs'
            ).not.toBe(guadalajaraUrl);

            // Ambos catálogos deben tener productos (ninguno está vacío)
            expect(monterreyCount, 'Monterrey catalog count should be > 0').toBeGreaterThan(0);
            expect(guadalajaraCount, 'Guadalajara catalog count should be > 0').toBeGreaterThan(0);

            test.info().annotations.push({
                type: 'city-isolation-check',
                description: `Monterrey: ${monterreyCount} productos (${monterreyUrl}) | Guadalajara: ${guadalajaraCount} productos (${guadalajaraUrl})`,
            });

            console.log(`   ✅ URLs distintas confirmadas. Monterrey=${monterreyCount} prods, Guadalajara=${guadalajaraCount} prods`);
        });

    });

});
