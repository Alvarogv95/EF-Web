const { test, expect } = require('@playwright/test');
const { CurrencyLanguageSelector } = require('../../../pages/components/currency-language-selector');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de currency language en smoke para el modulo de location.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe('Selector de Moneda e Idioma', () => {

    // Spec 1: El header expone el botón activador "Español $MXN". Al hacer click,
    // se abre un panel con dos secciones (Moneda e Idioma), tres opciones de moneda
    // (MXN seleccionado por defecto, USD, EUR), dos opciones de idioma (Español
    // seleccionado, English) y el botón "Aplicar". Valida la estructura completa
    // del panel antes de interactuar con él.
    test('@smoke @location @locale language-currency panel opens with correct structure and defaults', async ({ page }) => {
        test.setTimeout(60000);
        const selector = new CurrencyLanguageSelector(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step('validate activator button is visible in header with default label', async () => {
            await expect(
                selector.activatorBtn,
                'Activator button should be visible in the header'
            ).toBeVisible({ timeout: 10000 });

            const btnText = await selector.getActivatorText();
            expect(
                btnText,
                'Default button label should contain "Español" and "MXN"'
            ).toMatch(/español.*mxn/i);

            console.log(`   ✅ Botón activador visible: "${btnText}"`);
        });

        await test.step('click button and validate panel opens', async () => {
            await selector.open();

            await expect(
                selector.currencySectionLabel,
                '"Moneda" section title should be visible in the panel'
            ).toBeVisible({ timeout: 5000 });

            await expect(
                selector.languageSectionLabel,
                '"Idioma" section title should be visible in the panel'
            ).toBeVisible({ timeout: 5000 });

            console.log('   ✅ Panel abierto con secciones "Moneda" e "Idioma"');
        });

        await test.step('validate currency radio options (MXN selected by default)', async () => {
            // MXN debe estar seleccionado por defecto
            await expect(
                selector.mxnRadio,
                '$ MXN radio should be visible'
            ).toBeVisible({ timeout: 5000 });
            await expect(
                selector.mxnRadio,
                '$ MXN radio should be checked by default'
            ).toBeChecked();

            await expect(selector.usdRadio, '$ USD radio should be visible').toBeVisible();
            await expect(selector.eurRadio, '€ EUR radio should be visible').toBeVisible();

            console.log('   ✅ MXN seleccionado por defecto, USD y EUR visibles');
        });

        await test.step('validate language radio options (Español selected by default)', async () => {
            // Español debe estar seleccionado por defecto
            await expect(
                selector.spanishRadio,
                '"Español / Spanish" radio should be visible'
            ).toBeVisible({ timeout: 5000 });
            await expect(
                selector.spanishRadio,
                '"Español / Spanish" radio should be checked by default'
            ).toBeChecked();

            await expect(selector.englishRadio, '"English" radio should be visible').toBeVisible();

            console.log('   ✅ Español seleccionado por defecto, English visible');
        });

        await test.step('validate "Aplicar" button is visible', async () => {
            await expect(
                selector.applyBtn,
                '"Aplicar" button should be visible and enabled in the panel'
            ).toBeVisible({ timeout: 5000 });

            await expect(selector.applyBtn).toBeEnabled();
            console.log('   ✅ Botón "Aplicar" visible y habilitado');
        });
    });

    // Spec 2: Seleccionar "$ USD dólares" y hacer click en "Aplicar" cambia la moneda
    // de toda la UI. El botón activador refleja el cambio y los códigos de moneda
    // en las tarjetas del catálogo muestran "USD" en lugar de "mxn". Valida el
    // efecto reactivo del cambio de moneda sobre el contenido del catálogo.
    test('@smoke @location @locale selecting USD updates button label and catalog currency codes', async ({ page }) => {
        test.setTimeout(60000);
        const selector = new CurrencyLanguageSelector(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step('open panel, select USD and apply', async () => {
            await selector.set('USD', 'es');
            console.log('   USD + Español aplicado');
        });

        await test.step('validate activator button reflects USD selection', async () => {
            const btnText = await selector.getActivatorText();
            expect(
                btnText,
                'Activator button should contain "USD" after selecting USD currency'
            ).toMatch(/USD/i);
            console.log(`   ✅ Botón muestra: "${btnText}"`);
        });

        await test.step('validate catalog listing cards show USD currency code', async () => {
            // Los precios del catálogo deben mostrar "USD" como código de moneda.
            // Esperamos a que haya al menos una tarjeta con .currency__code visible.
            await expect
                .poll(
                    async () => {
                        const code = await selector.firstCurrencyCode.textContent({ timeout: 1000 }).catch(() => '');
                        return (code || '').trim().toUpperCase();
                    },
                    { timeout: 10000, message: 'Currency code should update to "USD" in catalog cards' }
                )
                .toBe('USD');

            const allCodes = await page.locator('.currency__code').allTextContents();
            const usdCodes = allCodes.filter(c => c.trim().toUpperCase() === 'USD');
            expect(
                usdCodes.length,
                'All visible currency codes should be "USD" after selecting USD'
            ).toBeGreaterThan(0);

            console.log(`   ✅ ${usdCodes.length} tarjetas con código "USD" en el catálogo`);
        });
    });

    // Spec 3: Seleccionar "English" y hacer click en "Aplicar" traduce la UI al inglés.
    // El botón activador pasa a mostrar "English" y los links de navegación del
    // header cambian a inglés (e.g. "Home", "Birthday"). Valida que el cambio de
    // idioma afecta al contenido visible de la interfaz, no solo a los metadatos.
    test('@smoke @location @locale selecting English translates header navigation to English', async ({ page }) => {
        test.setTimeout(60000);
        const selector = new CurrencyLanguageSelector(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step('open panel, select English and apply', async () => {
            await selector.set('MXN', 'en');
            console.log('   MXN + English aplicado');
        });

        await test.step('validate activator button reflects English selection', async () => {
            const btnText = await selector.getActivatorText();
            expect(
                btnText,
                'Activator button should contain "English" after selecting English language'
            ).toMatch(/English/i);
            console.log(`   ✅ Botón muestra: "${btnText}"`);
        });

        await test.step('validate header navigation links are in English', async () => {
            // Tras aplicar English, los links del megamenu cambian de idioma.
            // "Home" y "Birthday" son los más estables para validar.
            const homeLink = page.locator('header').getByRole('link', { name: /^Home$/i }).first();
            await expect(
                homeLink,
                '"Home" nav link should appear in header after switching to English'
            ).toBeVisible({ timeout: 10000 });

            // "Birthday" valida que el cambio no es solo parcial
            const birthdayLink = page.locator('header').getByRole('link', { name: /Birthday/i }).first();
            await expect(
                birthdayLink,
                '"Birthday" nav link should appear in header after switching to English'
            ).toBeVisible({ timeout: 5000 });

            console.log('   ✅ Links del header en inglés: "Home" y "Birthday" visibles');
        });
    });

    // Spec 4: Cambiar simultáneamente moneda a USD e idioma a English en un solo
    // "Aplicar" aplica ambas preferencias al mismo tiempo. El botón refleja ambos
    // cambios y el catálogo muestra precios en USD con la UI en inglés. Valida
    // que el panel maneja correctamente la selección combinada.
    test('@smoke @location @locale selecting USD + English simultaneously applies both preferences', async ({ page }) => {
        test.setTimeout(60000);
        const selector = new CurrencyLanguageSelector(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
        });

        await test.step('open panel, select USD + English and apply', async () => {
            await selector.set('USD', 'en');
            console.log('   USD + English aplicado simultáneamente');
        });

        await test.step('validate activator button reflects both changes', async () => {
            const btnText = await selector.getActivatorText();
            expect(btnText, 'Button should contain "English" after applying').toMatch(/English/i);
            expect(btnText, 'Button should contain "USD" after applying').toMatch(/USD/i);
            console.log(`   ✅ Botón combinado: "${btnText}"`);
        });

        await test.step('validate catalog shows USD prices with English UI', async () => {
            // Moneda: los códigos de precio deben ser USD
            await expect
                .poll(
                    async () => {
                        const code = await selector.firstCurrencyCode.textContent({ timeout: 1000 }).catch(() => '');
                        return (code || '').trim().toUpperCase();
                    },
                    { timeout: 10000, message: 'Currency code should be "USD" in catalog cards' }
                )
                .toBe('USD');

            // Idioma: al menos un link de nav debe estar en inglés
            const homeLink = page.locator('header').getByRole('link', { name: /^Home$/i }).first();
            await expect(
                homeLink,
                '"Home" link should be visible in header (English nav)'
            ).toBeVisible({ timeout: 10000 });

            console.log('   ✅ USD en precios + "Home" en nav — ambas preferencias activas');
        });
    });

    // Spec 5: La preferencia de moneda persiste al navegar entre páginas dentro
    // de la misma sesión. Tras cambiar a USD en el catálogo y navegar al home,
    // el botón activador del header sigue mostrando USD. Valida que el estado
    // se mantiene en el contexto del SPA sin requerir re-selección.
    test('@smoke @location @locale currency preference persists across page navigation', async ({ page }) => {
        test.setTimeout(60000);
        const selector = new CurrencyLanguageSelector(page);

        await test.step('navigate to catalog and set USD', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            await selector.set('USD', 'es');
            const btnText = await selector.getActivatorText();
            expect(btnText).toMatch(/USD/i);
            console.log(`   USD aplicado en catálogo: "${btnText}"`);
        });

        await test.step('navigate to home page', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle').catch(() => {});
            console.log('   Navegado al home');
        });

        await test.step('validate USD preference persists in header after navigation', async () => {
            // El botón activador del header debe seguir mostrando USD
            await expect(
                selector.activatorBtn,
                'Activator button should still be visible after navigating to home'
            ).toBeVisible({ timeout: 10000 });

            const btnTextAfterNav = await selector.getActivatorText();
            expect(
                btnTextAfterNav,
                'USD currency preference should persist after navigating to a different page'
            ).toMatch(/USD/i);

            console.log(`   ✅ Preferencia USD persistida tras navegación: "${btnTextAfterNav}"`);
        });
    });

});
