const { test, expect } = require('@playwright/test');
const { LocationSelector, LOCATION_MONTERREY, LOCATION_GUADALAJARA } = require('../../../pages/components/location-selector');
const { Search } = require('../../../pages/components/search');

// Objetivo:
// Validar el flujo de city change en smoke para el modulo de location.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe('City Change Mid-Session', () => {

    // Spec 1: Valida el cambio de ciudad mid-session desde el propio catálogo,
    // usando el selector de ubicación del header, que hoy es la ruta más estable.
    test('@smoke @location changing city mid-session updates catalog URL and shows products', async ({ page }) => {
        test.setTimeout(60000);
        const locationSelector = new LocationSelector(page);
        const search = new Search(page);

        await test.step('start session in Monterrey catalog', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            await search.validateResultsPageLoaded();
            expect(page.url(), 'Should start on Monterrey catalog').toMatch(/monterrey/i);
            console.log(`   Initial city: ${page.url()}`);
        });

        await test.step('open selector and change city to Guadalajara', async () => {
            await locationSelector.openLocationDialog();
            await locationSelector.selectLocationInDialog(
                LOCATION_GUADALAJARA.state,
                LOCATION_GUADALAJARA.city
            );
            await expect(page, 'URL should change to Guadalajara catalog after city change').toHaveURL(
                new RegExp(LOCATION_GUADALAJARA.city, 'i'),
                { timeout: 15000 }
            );
            console.log(`   New catalog URL: ${page.url()}`);
        });

        await test.step('validate Guadalajara catalog shows products', async () => {
            await search.validateResultsPageLoaded();
            const count = await search.getResultsCountValue();
            expect(count, 'Guadalajara catalog should show at least 1 product').toBeGreaterThan(0);
            console.log(`   ✅ Guadalajara catalog loaded with ${count} products`);
        });
    });

    // Spec 2: Valida que los catálogos de Monterrey y Guadalajara tienen URLs distintas
    // y que ambos devuelven productos visibles — asegurando que el contenido
    // de cada ciudad se sirve de forma independiente.
    test('@smoke @location Monterrey and Guadalajara catalogs should have unique URLs and products', async ({ page, browser }) => {
        test.setTimeout(60000);
        let monterreyUrl;
        let guadalajaraUrl;

        await test.step('navigate to Monterrey catalog and capture URL', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            const search = new Search(page);
            await search.validateResultsPageLoaded();

            monterreyUrl = page.url();
            const monterreyCount = await search.getResultsCountValue();
            expect(monterreyCount, 'Monterrey catalog should have products').toBeGreaterThan(0);
            expect(monterreyUrl, 'Monterrey URL should contain city slug').toMatch(/monterrey/i);
            console.log(`   Monterrey URL: ${monterreyUrl} — ${monterreyCount} products`);
        });

        await test.step('open Guadalajara catalog in isolated context and capture URL', async () => {
            const isolatedContext = await browser.newContext();
            try {
                const isolatedPage = await isolatedContext.newPage();
                const isolatedSearch = new Search(isolatedPage);
                const guadalajaraUrlAbsolute = new URL(`/${LOCATION_GUADALAJARA.slug}`, page.url()).toString();

                await isolatedPage.goto(guadalajaraUrlAbsolute, { waitUntil: 'domcontentloaded' });
                await isolatedSearch.validateResultsPageLoaded();

                guadalajaraUrl = isolatedPage.url();
                const guadalajaraCount = await isolatedSearch.getResultsCountValue();
                expect(guadalajaraCount, 'Guadalajara catalog should have products').toBeGreaterThan(0);
                expect(guadalajaraUrl, 'Guadalajara URL should contain city slug').toMatch(/guadalajara/i);
                console.log(`   Guadalajara URL: ${guadalajaraUrl} — ${guadalajaraCount} products`);
            } finally {
                await isolatedContext.close();
            }
        });

        await test.step('validate the two catalog URLs are different', async () => {
            expect(
                monterreyUrl,
                `Monterrey and Guadalajara should produce different catalog URLs`
            ).not.toBe(guadalajaraUrl);
            console.log('   ✅ Each city has a unique catalog URL with its own products');
        });
    });

    // Spec 3: Cuando el usuario está en el catálogo y el UI expone un botón
    // para cambiar ciudad, al hacer clic abre el diálogo de ubicación con los
    // campos de estado y ciudad. Aquí validamos la apertura del shell del diálogo.
    test('@smoke @location header location button should open city-change dialog', async ({ page }) => {
        test.setTimeout(60000);
        const locationSelector = new LocationSelector(page);

        await test.step('navigate to Monterrey catalog', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            const search = new Search(page);
            await search.validateResultsPageLoaded();
            console.log('   On Monterrey catalog');
        });

        await test.step('check for visible location-change button in catalog UI', async () => {
            const buttonAvailable = await locationSelector.isHeaderLocationButtonVisible(15000);
            test.skip(
                !buttonAvailable,
                'Catalog location-change button is not visible in this QA render variant.'
            );
        });

        await test.step('open location dialog from header button', async () => {
            await locationSelector.openLocationDialog();
            await expect(
                locationSelector.dialog,
                'Location change dialog should be visible after clicking header button'
            ).toBeVisible({ timeout: 10000 });
            await expect(
                locationSelector.dialogStateInput,
                'State input should be visible inside the dialog'
            ).toBeVisible({ timeout: 5000 });
            await expect(
                locationSelector.dialogCityInput,
                'City input should be visible inside the dialog'
            ).toBeVisible({ timeout: 5000 });
            console.log('   ✅ Location dialog opened from header button');
        });
    });

});
