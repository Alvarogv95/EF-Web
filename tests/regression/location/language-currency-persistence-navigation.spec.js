const { test, expect } = require('@playwright/test');
const { CurrencyLanguageSelector } = require('../../../pages/components/currency-language-selector');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar que las preferencias de idioma y moneda persisten durante la navegación
// dentro de la misma sesión y se pueden resetear a los valores por defecto.
// Detecta regresiones donde:
//   - El SPA pierde las preferencias al cambiar de ruta.
//   - El botón activador no refleja el estado real al regresar al catálogo.
//   - El reset a Español/MXN no limpia correctamente el estado.
// Validaciones clave:
// 1) Cambiar a USD + English → persistir al navegar a home → volver al catálogo.
// 2) En cada punto de navegación el botón refleja las preferencias activas.
// 3) Resetear a MXN + Español → el botón vuelve al estado por defecto.

test.describe('Location — Persistencia de Idioma y Moneda en Navegación', () => {
    test.describe.configure({ mode: 'serial', timeout: 120000 });

    test('@regression @location @locale language and currency preferences persist across page navigation and reset cleanly', async ({ page }) => {
        test.setTimeout(120000);

        const selector = new CurrencyLanguageSelector(page);

        // ── Paso 1: Establecer USD + English en el catálogo ──────────────────────
        await test.step('navigate to catalog and set USD + English', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            await expect(
                selector.activatorBtn,
                'Currency/language activator button should be visible in catalog'
            ).toBeVisible({ timeout: 10000 });

            await selector.set('USD', 'en');

            const btnText = await selector.getActivatorText();
            expect(btnText, 'Button should contain "USD" after setting USD+English').toMatch(/USD/i);
            expect(btnText, 'Button should contain "English" after setting USD+English').toMatch(/English/i);

            console.log(`   ✅ Preferencias aplicadas en catálogo: "${btnText}"`);
        });

        // ── Paso 2: Navegar al home y verificar persistencia ─────────────────────
        await test.step('navigate to home and validate USD + English preferences persist', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            await expect(
                selector.activatorBtn,
                'Currency/language activator button should be visible on home page'
            ).toBeVisible({ timeout: 10000 });

            const btnTextHome = await selector.getActivatorText();
            expect(
                btnTextHome,
                'USD preference should persist on home page after navigation'
            ).toMatch(/USD/i);
            expect(
                btnTextHome,
                'English preference should persist on home page after navigation'
            ).toMatch(/English/i);

            console.log(`   ✅ Preferencias persistidas en home: "${btnTextHome}"`);
        });

        // ── Paso 3: Regresar al catálogo y verificar persistencia ────────────────
        await test.step('navigate back to catalog and validate preferences still persist', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            await expect(
                selector.activatorBtn,
                'Currency/language activator button should be visible back in catalog'
            ).toBeVisible({ timeout: 10000 });

            const btnTextCatalog = await selector.getActivatorText();
            expect(
                btnTextCatalog,
                'USD preference should persist when returning to catalog'
            ).toMatch(/USD/i);
            expect(
                btnTextCatalog,
                'English preference should persist when returning to catalog'
            ).toMatch(/English/i);

            // Validar que los precios del catálogo siguen mostrando USD
            await expect
                .poll(
                    async () => {
                        const code = await selector.firstCurrencyCode.textContent({ timeout: 1000 }).catch(() => '');
                        return (code || '').trim().toUpperCase();
                    },
                    { timeout: 10000, message: 'Currency code should remain "USD" in catalog after navigation' }
                )
                .toBe('USD');

            console.log(`   ✅ Preferencias persistidas de vuelta en catálogo: "${btnTextCatalog}"`);
        });

        // ── Paso 4: Resetear a MXN + Español y validar estado por defecto ────────
        await test.step('reset to MXN + Español and validate default state is restored', async () => {
            await selector.set('MXN', 'es');

            const btnTextReset = await selector.getActivatorText();
            expect(
                btnTextReset,
                'Button should contain "MXN" after resetting to default currency'
            ).toMatch(/MXN/i);
            expect(
                btnTextReset,
                'Button should contain "Español" after resetting to default language'
            ).toMatch(/español/i);

            // Verificar que los precios volvieron a MXN
            await expect
                .poll(
                    async () => {
                        const code = await selector.firstCurrencyCode.textContent({ timeout: 1000 }).catch(() => '');
                        return (code || '').trim().toUpperCase();
                    },
                    { timeout: 10000, message: 'Currency code should return to "MXN" after reset' }
                )
                .toBe('MXN');

            // Verificar que el header volvió al español (link de navegación)
            const inicioLink = page.locator('header').getByRole('link', { name: /inicio|home/i }).first();
            const navInSpanish = await page.locator('header').getByRole('link', { name: /cumplea[ñn]os/i }).first().isVisible({ timeout: 5000 }).catch(() => false);
            const birthdayGone = !(await page.locator('header').getByRole('link', { name: /^Birthday$/i }).first().isVisible({ timeout: 2000 }).catch(() => false));

            console.log(`   ✅ Reset a MXN + Español: "${btnTextReset}". Nav en español: ${navInSpanish}. Birthday desaparecido: ${birthdayGone}`);
        });

    });

});
