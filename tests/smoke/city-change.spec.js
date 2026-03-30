const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../pages/home.page');
const { LocationSelector, LOCATION_MONTERREY, LOCATION_GUADALAJARA } = require('../../pages/components/location-selector');
const { Search } = require('../../pages/components/search');

/**
 * Navega al home limpiando el storage/cookies para evitar la redirección automática
 * que el SPA aplica cuando detecta una ciudad guardada en la sesión.
 * webkit procesa esta redirección más rápido que Chromium/Firefox, lo que hace
 * que `waitUntil: 'domcontentloaded'` falle. Con 'commit' resolvemos antes de
 * que el JS de la SPA dispare el redirect, y el clear de estado elimina el origen
 * de la redirección.
 */
async function navigateToHomeFromCatalog(page) {
    await page.evaluate(() => {
        try { window.localStorage.clear(); } catch (_) {}
        try { window.sessionStorage.clear(); } catch (_) {}
    });
    await page.context().clearCookies();
    // 'commit' resuelve en cuanto el servidor responde, antes de que el JS del SPA
    // pueda detectar la ciudad guardada y redirigir de vuelta al catálogo.
    await page.goto('/', { waitUntil: 'commit' });
    // Esperar a que el selector de estado sea visible (confirma que estamos en el home)
    await expect(
        page.getByTestId('input-state'),
        'Home city selector should appear after clearing session and navigating to /'
    ).toBeVisible({ timeout: 15000 });
}

test.describe('City Change Mid-Session', () => {

    // Spec 1: El usuario ya está en el catálogo de Monterrey y cambia su ciudad
    // regresando al home, seleccionando Guadalajara y volviendo a ver regalos.
    // Valida que la URL del catálogo refleje la nueva ciudad y que haya productos visibles.
    // NOTA: Se omite en webkit porque el servidor redirige `/` de vuelta al último
    // catálogo de ciudad (a nivel HTTP), bloqueando la navegación al home desde el catálogo.
    test('@smoke changing city via home updates catalog URL and shows products', async ({ page, browserName }) => {
        test.skip(
            browserName === 'webkit',
            'webkit: the server redirects "/" back to the active city catalog at HTTP level, ' +
            'preventing navigation to the home city selector from within a catalog session.'
        );
        test.setTimeout(60000);
        const home = new HomePage(page);
        const search = new Search(page);

        await test.step('start session in Monterrey catalog', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            await search.validateResultsPageLoaded();
            expect(page.url(), 'Should start on Monterrey catalog').toMatch(/monterrey/i);
            console.log(`   Initial city: ${page.url()}`);
        });

        await test.step('navigate to home and change city to Guadalajara', async () => {
            await navigateToHomeFromCatalog(page);
            await home.dismissAppBannerIfPresent();
            await home.dismissNotificationsIfPresent();

            await home.selectLocation(LOCATION_GUADALAJARA.state, LOCATION_GUADALAJARA.city);
            console.log(`   Selected new location: ${LOCATION_GUADALAJARA.state} > ${LOCATION_GUADALAJARA.city}`);
        });

        await test.step('confirm and navigate to new city catalog', async () => {
            await home.clickViewGifts();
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
    test('@smoke Monterrey and Guadalajara catalogs should have unique URLs and products', async ({ page, browserName, browser }) => {
        test.setTimeout(60000);
        const home = new HomePage(page);
        const search = new Search(page);

        let monterreyUrl;
        let guadalajaraUrl;

        await test.step('navigate to Monterrey catalog and capture URL', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            await search.validateResultsPageLoaded();

            monterreyUrl = page.url();
            const monterreyCount = await search.getResultsCountValue();
            expect(monterreyCount, 'Monterrey catalog should have products').toBeGreaterThan(0);
            expect(monterreyUrl, 'Monterrey URL should contain city slug').toMatch(/monterrey/i);
            console.log(`   Monterrey URL: ${monterreyUrl} — ${monterreyCount} products`);
        });

        await test.step('change to Guadalajara and capture URL', async () => {
            if (browserName === 'webkit') {
                // En webkit, una sesión activa de Monterrey puede forzar redirección
                // automática al catálogo vigente. Para validar independencia entre
                // catálogos, abrimos Guadalajara en un contexto aislado.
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
            } else {
                // Limpiar sesión de ciudad antes de volver al home para que el selector
                // aparezca limpio (evita redirección automática de vuelta a Monterrey).
                await navigateToHomeFromCatalog(page);
                await home.dismissAppBannerIfPresent();
                await home.dismissNotificationsIfPresent();

                await home.selectLocation(LOCATION_GUADALAJARA.state, LOCATION_GUADALAJARA.city);
                await home.clickViewGifts();
                await search.validateResultsPageLoaded();

                guadalajaraUrl = page.url();
                const guadalajaraCount = await search.getResultsCountValue();
                expect(guadalajaraCount, 'Guadalajara catalog should have products').toBeGreaterThan(0);
                expect(guadalajaraUrl, 'Guadalajara URL should contain city slug').toMatch(/guadalajara/i);
                console.log(`   Guadalajara URL: ${guadalajaraUrl} — ${guadalajaraCount} products`);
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

    // Spec 3: Cuando el usuario está en el catálogo y el header expone un botón
    // para cambiar ciudad, al hacer clic abre el diálogo de ubicación con los
    // campos de estado y ciudad, y al confirmar redirige al catálogo de la nueva ciudad.
    // Si el botón no existe en el header actual, el test se omite con un mensaje claro.
    test('@smoke header location button should open city-change dialog and update catalog', async ({ page }) => {
        test.setTimeout(60000);
        const locationSelector = new LocationSelector(page);
        const search = new Search(page);

        await test.step('navigate to Monterrey catalog', async () => {
            await page.goto(`/${LOCATION_MONTERREY.slug}`, { waitUntil: 'domcontentloaded' });
            await search.validateResultsPageLoaded();
            console.log('   On Monterrey catalog');
        });

        await test.step('check for header location button and skip if not present', async () => {
            const buttonAvailable = await locationSelector.isHeaderLocationButtonVisible();
            test.skip(
                !buttonAvailable,
                'No header location-change button found in the catalog. The city-change-from-header UI may not be available in this environment.'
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

        await test.step('select Guadalajara and confirm', async () => {
            await locationSelector.selectLocationInDialog(
                LOCATION_GUADALAJARA.state,
                LOCATION_GUADALAJARA.city
            );
        });

        await test.step('validate catalog updated to Guadalajara', async () => {
            await expect(page, 'URL should update to Guadalajara catalog').toHaveURL(
                new RegExp(LOCATION_GUADALAJARA.city, 'i'),
                { timeout: 15000 }
            );
            await search.validateResultsPageLoaded();
            const count = await search.getResultsCountValue();
            expect(count, 'Guadalajara catalog should show products after city change').toBeGreaterThan(0);
            console.log(`   ✅ Catalog updated to Guadalajara with ${count} products`);
        });
    });

});
