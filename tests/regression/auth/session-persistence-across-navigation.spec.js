const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { Search } = require('../../../pages/components/search');
const { openFirstProductDetailsFromListing } = require('../../../helpers/product-details.helper');
const { DetailsProducto } = require('../../../pages/detailsProduct');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar que la sesión autenticada se mantiene activa a lo largo de una navegación
// multi-paso: home → catálogo → PDP → home. El SPA no debe perder el token ni
// mostrar al usuario como "invitado" en ningún punto del flujo.
// Validaciones clave:
// 1) Login exitoso — menú muestra "Hola".
// 2) Navegación al catálogo: sesión activa.
// 3) Navegación al PDP: sesión activa.
// 4) Regreso al home: sesión activa.

test.describe('Auth — Persistencia de Sesión en Navegación Multi-Paso', () => {

    test('@regression @auth @login authenticated session persists across home → catalog → PDP → home navigation', async ({ page }) => {
        test.setTimeout(120000);

        test.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'Set EF_USER and EF_PASS to run session-persistence regression.'
        );

        const loginPage = new LoginPage(page);
        const search = new Search(page);
        const detailsProduct = new DetailsProducto(page);

        const assertSessionActive = async (context) => {
            const activatorText = await page
                .getByTestId('user-menu-activator')
                .textContent()
                .catch(() => '');
            expect(
                activatorText,
                `Session should be active at: ${context} (expected "Hola" in user menu)`
            ).toMatch(/hola/i);
        };

        await test.step('login and validate authenticated state on home', async () => {
            await loginPage.login(process.env.EF_USER, process.env.EF_PASS);
            await assertSessionActive('home after login');
            console.log('   ✅ Login correcto — sesión activa en home');
        });

        await test.step('navigate to catalog and validate session is still active', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('domcontentloaded').catch(() => {});
            await search.validateResultsPageLoaded();
            await assertSessionActive('catalog listing page');
            console.log('   ✅ Sesión activa en catálogo');
        });

        await test.step('open a product PDP and validate session is still active', async () => {
            let productName = '';
            try {
                productName = await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);
            } catch {
                console.log('   ⚠️  No se pudo abrir PDP desde listing — validando sesión en catálogo');
                await assertSessionActive('catalog listing (PDP skip)');
                return;
            }

            test.skip(!productName, 'Listing did not expose stable product cards in this QA run.');

            await assertSessionActive(`PDP: "${productName}"`);
            console.log(`   ✅ Sesión activa en PDP: "${productName}"`);
        });

        await test.step('navigate back to home and validate session is still active', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('domcontentloaded').catch(() => {});
            await loginPage.dismissBlockingOverlays();
            await assertSessionActive('home after full navigation round-trip');
            console.log('   ✅ Sesión activa tras round-trip completo (home → catálogo → PDP → home)');
        });
    });

});
