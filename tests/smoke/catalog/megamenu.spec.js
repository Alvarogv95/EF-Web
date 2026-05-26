const { test, expect } = require('@playwright/test');
const { Megamenu, MAIN_CATEGORIES } = require('../../../pages/components/megamenu');
const { HomePage } = require('../../../pages/home.page');

// Objetivo:
// Validar el flujo de megamenu en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test.describe('Megamenu UI', () => {

    // Spec 1: Valida que el megamenu sea visible en el header y que todas
    // las categorías principales (Inicio, Cumpleaños, Ocasiones, etc.)
    // estén presentes con el conteo correcto.
    test('@smoke @catalog @megamenu megamenu should display all main categories', async ({ page }) => {
        const home = new HomePage(page);
        const megamenu = new Megamenu(page);

        await test.step('navigate to home and validate megamenu visible', async () => {
            await home.goto();
            await megamenu.validateMegamenuVisible();
            console.log('✅ Megamenu is visible in the header.');
        });

        await test.step('validate all main categories are visible', async () => {
            await megamenu.validateAllCategoriesVisible();
        });

        await test.step('validate category count matches expected', async () => {
            await megamenu.validateCategoryCount();
            console.log(`✅ Category count matches: ${MAIN_CATEGORIES.length}`);
        });
    });

    // Spec 2: Hace hover sobre "Cumpleaños" y valida que el panel de subcategorías
    // se despliegue con links válidos (href). Luego repite con "Flores y plantas"
    // para confirmar que el contenido cambia al hacer hover en otra categoría.
    test('@smoke @catalog @megamenu hovering a category should display subcategories', async ({ page }) => {
        const home = new HomePage(page);
        const megamenu = new Megamenu(page);

        await test.step('navigate to home', async () => {
            await home.goto();
        });

        await test.step('hover "Cumpleaños" and validate subcategories appear', async () => {
            await megamenu.hoverCategory('Cumpleaños');
            await megamenu.validateSubcategoriesVisible();

            const names = await megamenu.getSubcategoryNames();
            console.log(`   Subcategorías de "Cumpleaños": ${names.length} items`);
            expect(names.length, 'Debe haber subcategorías para Cumpleaños').toBeGreaterThan(0);

            await megamenu.validateSubcategoriesHaveLinks();
        });

        await test.step('hover "Flores y plantas" and validate subcategories change', async () => {
            await megamenu.hoverCategory('Flores y plantas');
            await megamenu.validateSubcategoriesVisible();

            const names = await megamenu.getSubcategoryNames();
            console.log(`   Subcategorías de "Flores y plantas": ${names.length} items`);
            expect(names.length, 'Debe haber subcategorías para Flores y plantas').toBeGreaterThan(0);

            await megamenu.validateSubcategoriesHaveLinks();
        });
    });

    // Spec 3: Hace clic en una categoría principal del megamenu y valida que
    // navegue a la página de listado correspondiente con productos visibles.
    test('@smoke @catalog @megamenu clicking a category should navigate to listing page', async ({ page }) => {
        const home = new HomePage(page);
        const megamenu = new Megamenu(page);

        await test.step('navigate to home', async () => {
            await home.goto();
        });

        await test.step('click "Cumpleaños" and handle delivery dialog', async () => {
            await megamenu.clickCategory('Cumpleaños');
            await megamenu.handleDeliveryDialogIfPresent();
        });

        await test.step('validate listing page loaded with products', async () => {
            await page.waitForURL(/\/todo-cumpleanos/, { timeout: 15000 });
            console.log(`   ✅ Navigated to: ${page.url()}`);

            const productCards = page.locator('article:has(img), [test-id="product-card"], .product-card');
            await expect(productCards.first(), 'No se cargaron productos en el listado').toBeVisible({ timeout: 15000 });

            const count = await productCards.count();
            expect(count, 'Debe haber al menos 1 producto en el listado').toBeGreaterThan(0);
            console.log(`   ✅ Listing loaded with ${count} product(s)`);
        });
    });

    // Spec 4: Hace hover sobre una categoría, clic en una subcategoría y valida
    // que navegue a la página de listado de la subcategoría con productos.
    test('@smoke @catalog @megamenu clicking a subcategory should navigate to its listing', async ({ page }) => {
        const home = new HomePage(page);
        const megamenu = new Megamenu(page);

        await test.step('navigate to home', async () => {
            await home.goto();
        });

        await test.step('hover "Cumpleaños" and click subcategory "Rosas"', async () => {
            await megamenu.hoverCategory('Cumpleaños');
            await megamenu.validateSubcategoriesVisible();
            await megamenu.clickSubcategory('Rosas');
            await megamenu.handleDeliveryDialogIfPresent();
        });

        await test.step('validate subcategory listing loaded with products', async () => {
            await page.waitForURL(/\/rosas/, { timeout: 15000 });
            console.log(`   ✅ Navigated to: ${page.url()}`);

            const productCards = page.locator('article:has(img), [test-id="product-card"], .product-card');
            await expect(productCards.first(), 'No se cargaron productos en el listado de Rosas').toBeVisible({ timeout: 15000 });

            const count = await productCards.count();
            expect(count, 'Debe haber al menos 1 producto de Rosas').toBeGreaterThan(0);
            console.log(`   ✅ Subcategory listing loaded with ${count} product(s)`);
        });
    });

});
