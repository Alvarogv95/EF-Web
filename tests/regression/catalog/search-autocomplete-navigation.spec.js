const { test, expect } = require('@playwright/test');
const { Search } = require('../../../pages/components/search');
const { catalogPath } = require('../../../helpers/routes.helper');

const SEARCH_TERM = 'peluches';

function slugify(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

async function openCatalogAndSearch(page, search) {
    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    const autocompleteAvailable = await search.search(SEARCH_TERM);
    test.skip(
        !autocompleteAvailable,
        `Autocomplete for "${SEARCH_TERM}" is not available in this QA run.`
    );

    await search.validateAutocompleteVisible();
    await search.validateCategorySuggestions();
    await search.validateProductSuggestions();
}

// Objetivo:
// Validar la navegación avanzada del autocomplete de búsqueda en catálogo.
// El mismo término debe mostrar sugerencias de categoría y producto; al hacer
// clic en cada tipo de sugerencia, la app debe navegar al destino correcto sin
// perder el texto que el usuario escribió en el header.
// Validaciones clave:
// 1) El autocomplete muestra categorías y productos para el término buscado.
// 2) Una sugerencia de categoría abre un listing de categoría con productos.
// 3) Una sugerencia de producto abre PDP con el nombre del producto seleccionado.
// 4) El input conserva el término buscado después de navegar.

test.describe('Catalog — Autocomplete de busqueda avanzada', () => {
    test.describe.configure({ mode: 'serial', timeout: 120000 });

    // Spec 1: Selecciona una sugerencia de categoría desde el autocomplete y
    // confirma que abre un listing de categoría, no un PDP ni el home. Además
    // valida que el término escrito sigue presente en la barra de búsqueda.
    test('@regression @catalog @search @autocomplete category suggestion should navigate to category listing', async ({ page }) => {
        test.setTimeout(90000);

        const search = new Search(page);
        let categoryName;
        let categorySlug;

        await test.step(`buscar "${SEARCH_TERM}" y validar sugerencias mixtas`, async () => {
            await openCatalogAndSearch(page, search);

            categoryName = (await search.categoryNames.first().textContent())?.trim();
            expect(categoryName, 'La primera sugerencia de categoria debe tener nombre').toBeTruthy();
            categorySlug = slugify(categoryName);
            console.log(`   Categoria seleccionada desde autocomplete: "${categoryName}"`);
        });

        await test.step('hacer clic en la categoria y validar listing', async () => {
            await search.categorySuggestions.first().click();

            await expect
                .poll(() => new URL(page.url()).pathname, {
                    timeout: 15000,
                    message: `La URL no navego a la categoria esperada "${categorySlug}"`,
                })
                .toContain(categorySlug);

            await search.validateResultsPageLoaded();
            const productCount = await search.getResultsCountValue();
            expect(productCount, `La categoria "${categoryName}" debe mostrar productos`).toBeGreaterThan(0);
            console.log(`   Listing de categoria cargado con ${productCount} productos.`);
        });

        await test.step('validar que el termino buscado se conserva en el header', async () => {
            await expect(search.searchInput, 'El input de busqueda debe seguir visible').toBeVisible({ timeout: 10000 });
            await expect(search.searchInput, 'El input debe conservar el termino buscado').toHaveValue(SEARCH_TERM);
            console.log(`   Termino preservado en header: "${SEARCH_TERM}"`);
        });
    });

    // Spec 2: Selecciona una sugerencia de producto desde el autocomplete y
    // confirma que abre el PDP del producto sugerido. Esto protege la diferencia
    // funcional entre sugerencias de categoria y sugerencias de producto.
    test('@regression @catalog @search @autocomplete product suggestion should navigate to PDP', async ({ page }) => {
        test.setTimeout(90000);

        const search = new Search(page);
        let productName;

        await test.step(`buscar "${SEARCH_TERM}" y capturar producto sugerido`, async () => {
            await openCatalogAndSearch(page, search);

            productName = (await search.productNames.first().textContent())?.trim();
            expect(productName, 'La primera sugerencia de producto debe tener nombre').toBeTruthy();
            console.log(`   Producto seleccionado desde autocomplete: "${productName}"`);
        });

        await test.step('hacer clic en el producto y validar PDP', async () => {
            await search.productSuggestions.first().click();

            await expect
                .poll(() => new URL(page.url()).pathname.split('/').filter(Boolean).length, {
                    timeout: 15000,
                    message: 'La sugerencia de producto no navego a una URL de PDP.',
                })
                .toBeGreaterThanOrEqual(3);

            const pdpProductTitle = page.locator('.title-xs-semibold.text-ellipsis.text-black-primary').first();
            await expect(pdpProductTitle, 'El PDP debe mostrar el titulo del producto').toBeVisible({ timeout: 15000 });

            const title = (await pdpProductTitle.textContent())?.trim();
            expect(title, 'El titulo del PDP debe corresponder al producto sugerido').toContain(productName);
            console.log(`   PDP cargado correctamente: "${title}"`);
        });

        await test.step('validar que el termino buscado se conserva despues de abrir PDP', async () => {
            await expect(search.searchInput, 'El input de busqueda debe seguir visible en PDP').toBeVisible({ timeout: 10000 });
            await expect(search.searchInput, 'El input debe conservar el termino buscado en PDP').toHaveValue(SEARCH_TERM);
            console.log(`   Termino preservado en PDP: "${SEARCH_TERM}"`);
        });
    });
});
