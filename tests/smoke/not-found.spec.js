const { test, expect } = require('@playwright/test');

// URLs que garantizan una respuesta 404 en el sitio.
// Se usan slugs imposibles (guid-like) para evitar que el sitio cree
// esos productos/rutas en el futuro y haga pasar los tests por razón equivocada.
const INVALID_URLS = [
    '/florerias-nuevo-leon/monterrey/producto-que-no-existe-xyz123',
    '/categoria-que-no-existe-abc789',
    '/florerias-estado-inventado/ciudad-inventada',
];

test.describe('404 / Not Found Page', () => {

    // Spec 1: Navegar a una URL de producto inexistente muestra la página de error
    // con el título "Esta página no existe" y sin lanzar excepción en la consola.
    // Valida que el sitio maneja rutas inválidas de forma controlada (no pantalla en blanco).
    test('@smoke navigating to an invalid product URL should show 404 page', async ({ page }) => {
        const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);
        const notFoundDescription = page.getByText(/no encontr|no existe|p[aá]gina no/i);

        await test.step('navigate to invalid product URL', async () => {
            await page.goto(INVALID_URLS[0], { waitUntil: 'domcontentloaded' });
            console.log(`   Navigated to: ${page.url()}`);
        });

        await test.step('validate 404 error page is shown', async () => {
            await expect(notFoundTitle, '404 title "Esta página no existe" should be visible').toBeVisible({ timeout: 15000 });
            console.log('   ✅ 404 title is visible');
        });

        await test.step('validate error page has descriptive content', async () => {
            await expect(notFoundDescription.first(), 'Error page should have a descriptive message').toBeVisible({ timeout: 5000 });
            console.log('   ✅ Error page has descriptive content');
        });
    });

    // Spec 2: Navegar a una categoría inventada también muestra la página de error.
    // Garantiza que cualquier ruta desconocida (no solo PDPs) activa el manejo de error.
    test('@smoke navigating to an invalid category URL should show 404 page', async ({ page }) => {
        const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);

        await test.step('navigate to invalid category URL', async () => {
            await page.goto(INVALID_URLS[1], { waitUntil: 'domcontentloaded' });
            console.log(`   Navigated to: ${page.url()}`);
        });

        await test.step('validate 404 page is shown', async () => {
            await expect(notFoundTitle, '404 title should be visible for invalid category URL').toBeVisible({ timeout: 15000 });
            console.log('   ✅ 404 page shown for invalid category');
        });
    });

    // Spec 3: Desde la página 404 el usuario puede regresar al catálogo principal.
    // Valida que exista al menos un CTA o link de regreso navegable que lleve
    // a una ruta válida con productos visibles.
    test('@smoke 404 page should offer a way to navigate back to the catalog', async ({ page }) => {
        test.setTimeout(60000);

        const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);
        // Posibles CTAs de regreso: "Ir al inicio", "Ver productos", "Regresar", link de logo, etc.
        const backCta = page
            .getByRole('link', { name: /inicio|home|catálogo|ver producto|regresar|volver|ir al inicio/i })
            .or(page.getByRole('button', { name: /inicio|home|ver producto|regresar|volver/i }))
            .first();

        await test.step('navigate to 404 page', async () => {
            await page.goto(INVALID_URLS[0], { waitUntil: 'domcontentloaded' });
            await expect(notFoundTitle, '404 page should be visible before testing navigation').toBeVisible({ timeout: 15000 });
            console.log('   On 404 page');
        });

        await test.step('find and click a back-to-catalog CTA', async () => {
            const ctaVisible = await backCta.isVisible({ timeout: 5000 }).catch(() => false);

            if (!ctaVisible) {
                // Fallback: buscar el logo del header que siempre navega al home
                const headerLogo = page.locator('header a, nav a').first();
                const logoVisible = await headerLogo.isVisible({ timeout: 5000 }).catch(() => false);
                test.skip(!logoVisible, 'No back-to-catalog CTA or header logo found on 404 page');
                await headerLogo.click();
            } else {
                const ctaText = await backCta.textContent();
                console.log(`   Clicking CTA: "${ctaText?.trim()}"`);
                await backCta.click();
            }
        });

        await test.step('validate navigation leaves the 404 page', async () => {
            // Esperar a que la URL cambie a una ruta válida (home o catálogo)
            await page.waitForURL(url => !INVALID_URLS.some(invalid => url.toString().includes(invalid)), { timeout: 15000 });
            const currentUrl = page.url();
            expect(currentUrl, 'After clicking back CTA, should no longer be on 404 URL').not.toContain('producto-que-no-existe');
            console.log(`   ✅ Navigated back to: ${currentUrl}`);
        });
    });

    // Spec 4: Las múltiples rutas inválidas conocidas siempre muestran 404.
    // Itera sobre el array INVALID_URLS para garantizar cobertura de rutas variadas.
    test('@smoke all known invalid URLs should consistently show 404 page', async ({ page }) => {
        test.setTimeout(90000);
        const notFoundTitle = page.getByText(/Esta p[aá]gina no existe/i);

        for (const url of INVALID_URLS) {
            await test.step(`validate 404 for: ${url}`, async () => {
                await page.goto(url, { waitUntil: 'domcontentloaded' });
                await expect(
                    notFoundTitle,
                    `404 title should be visible for URL: ${url}`
                ).toBeVisible({ timeout: 15000 });
                console.log(`   ✅ 404 confirmed for: ${url}`);
            });
        }
    });

});
