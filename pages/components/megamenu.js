const { expect } = require('@playwright/test');
const t = require('../../helpers/storefront.testids');

// Categorías principales del megamenu con sus URLs esperadas
const MAIN_CATEGORIES = [
    { name: 'Inicio', href: '/mas-vendidos?mc=13' },
    { name: 'Cumpleaños', href: '/todo-cumpleanos?mc=14' },
    { name: 'Ocasiones', href: '/todos-los-productos?mc=1' },
    { name: 'Flores y plantas', href: '/todas-las-flores?mc=5' },
    { name: 'Postres y Botanas', href: '/postres-botanas-y-bebidas?mc=2' },
    { name: 'Personalizados', href: '/todo-personalizado?mc=3' },
    { name: 'Globos', href: '/globos?mc=4' },
    { name: 'Regalos', href: '/todos-los-regalos?mc=6' },
    { name: 'Vinos y Licores', href: '/todas-las-bebidas?mc=20' },
];

class Megamenu {
    constructor(page) {
        this.page = page;

        // Contenedor principal del megamenu
        this.megamenuSection = page.locator('section.megamenu');
        this.megamenuNav = page.locator('nav.megamenu__nav');

        // Links de categorías principales
        this.categoryLinks = page.locator('a.megamenu__category-link');

        // Panel de subcategorías (aparece al hacer hover)
        this.subcategoriesWrapper = page.locator('.megamenu__subcategories-wrapper');
        this.subcategoriesPanel = page.locator('.megamenu__subcategories');
        this.subcategoryLinks = page.locator('.megamenu__subcategories a');
    }

    // --- Validaciones del megamenu ---

    async validateMegamenuVisible() {
        await expect(this.megamenuNav, 'La navegación del megamenu no es visible').toBeVisible({ timeout: 10000 });
    }

    async validateAllCategoriesVisible() {
        for (const category of MAIN_CATEGORIES) {
            const link = this.categoryLinks.filter({ hasText: category.name }).first();
            await expect(link, `La categoría "${category.name}" no es visible`).toBeVisible({ timeout: 5000 });
        }
        console.log(`   ✅ ${MAIN_CATEGORIES.length} categorías principales visibles`);
    }

    async validateCategoryCount() {
        const count = await this.categoryLinks.count();
        expect(count, 'El número de categorías no coincide (debe exponer la mayoría del menú)').toBeGreaterThanOrEqual(
            Math.min(6, MAIN_CATEGORIES.length)
        );
    }

    // --- Interacción con hover ---

    async hoverCategory(categoryName) {
        const link = this.categoryLinks.filter({ hasText: categoryName }).first();
        await expect(link, `La categoría "${categoryName}" no es visible`).toBeVisible();
        for (let attempt = 0; attempt < 3; attempt++) {
            await link.hover().catch(() => {});
            await this.page.waitForTimeout(500);
            const panelVisible = await this.subcategoriesWrapper.isVisible().catch(() => false);
            if (panelVisible) {
                return;
            }
        }
    }

    async validateSubcategoriesVisible() {
        await expect(
            this.subcategoriesWrapper,
            'El panel de subcategorías no es visible'
        ).toBeVisible({ timeout: 8000 });
    }

    async getSubcategoryNames() {
        const count = await this.subcategoryLinks.count();
        const names = [];
        for (let i = 0; i < count; i++) {
            const text = await this.subcategoryLinks.nth(i).textContent();
            names.push(text?.trim());
        }
        return names;
    }

    async validateSubcategoriesHaveLinks() {
        const count = await this.subcategoryLinks.count();
        expect(count, 'No se encontraron subcategorías').toBeGreaterThan(0);

        for (let i = 0; i < count; i++) {
            const href = await this.subcategoryLinks.nth(i).getAttribute('href');
            expect(href, `La subcategoría ${i} no tiene href`).toBeTruthy();
        }
        console.log(`   ✅ ${count} subcategorías con links válidos`);
    }

    // --- Navegación ---

    async clickCategory(categoryName) {
        const link = this.categoryLinks.filter({ hasText: categoryName }).first();
        await link.click();
    }

    async clickSubcategory(subcategoryName) {
        const link = this.subcategoryLinks.filter({ hasText: subcategoryName }).first();
        await expect(link, `La subcategoría "${subcategoryName}" no es visible`).toBeVisible();
        await link.click();
    }

    // --- Diálogo de entrega ---

    // Al hacer clic en una categoría/subcategoría sin ubicación seleccionada,
    // el sitio muestra un diálogo modal "¿A dónde quieres enviar?" que requiere
    // seleccionar estado y ciudad antes de navegar al listado.
    async handleDeliveryDialogIfPresent(state = 'Nuevo León', city = 'Monterrey') {
        const dialog = this.page.locator('.v-dialog:visible');
        const dialogAppeared = await dialog
            .waitFor({ state: 'visible', timeout: 5000 })
            .then(() => true)
            .catch(() => false);

        if (!dialogAppeared) return false;

        console.log('   Delivery dialog detected, selecting location...');

        const dialogState = dialog.getByTestId(t.delivery.state);
        await dialogState.click();
        const stateOverlay = this.page.locator('.v-overlay__content:visible').last();
        const stateOption = stateOverlay.locator('.v-list-item-title').filter({ hasText: state }).first();
        await stateOption.waitFor({ state: 'visible', timeout: 10000 });
        await stateOption.click();

        const dialogCity = dialog.getByTestId(t.delivery.city);
        await dialogCity.click();
        const cityOverlay = this.page.locator('.v-overlay__content:visible').last();
        const cityOption = cityOverlay.locator('.v-list-item-title').filter({ hasText: city }).first();
        await cityOption.waitFor({ state: 'visible', timeout: 10000 });
        await cityOption.click();

        const viewGiftsBtn = dialog
            .getByTestId(t.delivery.searchItemsHome)
            .or(dialog.getByRole('button', { name: /ver regalos/i }));
        await viewGiftsBtn.click();
        console.log(`   Location set in dialog: ${state} > ${city}`);
        return true;
    }
}

module.exports = { Megamenu, MAIN_CATEGORIES };
