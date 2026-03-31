const { expect } = require('@playwright/test');

// Ciudades de prueba para city change mid-session
const LOCATION_MONTERREY = { state: 'Nuevo León', city: 'Monterrey', slug: 'florerias-nuevo-leon/monterrey' };
const LOCATION_GUADALAJARA = { state: 'Jalisco', city: 'Guadalajara', slug: 'florerias-jalisco/guadalajara' };

class LocationSelector {
    constructor(page) {
        this.page = page;

        // Candidatos para el botón de cambio de ciudad en el catálogo.
        // En QA el control principal suele vivir en ".delivery-container" y no siempre expone test-id.
        this.headerLocationButtonCandidates = [
            page.getByTestId('btn-city-selector').first(),
            page.getByTestId('btn-location').first(),
            page.getByTestId('btn-change-city').first(),
            page
                .locator('.delivery-container button:visible')
                .filter({ hasNot: page.getByTestId('btn-activator-delivery-block-select') })
                .first(),
            page
                .locator('header')
                .getByRole('button', { name: /enviar|ubicaci[oó]n|ciudad|nuevo\s*le[oó]n|jalisco|monterrey|guadalajara/i })
                .first(),
        ];

        // Diálogo "¿A dónde quieres enviar?" que aparece al hacer clic en el selector de ciudad
        this.dialog = page.locator('.v-dialog:visible');
        this.dialogStateInput = this.dialog.getByTestId('input-state');
        this.dialogCityInput = this.dialog.getByTestId('input-city');
        // En catalogo el CTA suele ser "Ver regalos", pero en carrito aparece como "Confirmar".
        this.dialogConfirmButton = this.dialog.getByRole('button', { name: /ver regalos|confirmar/i }).first();

        // Indicador de ciudad actual en la página (para validar qué ciudad está activa)
        this.currentCityIndicator = page
            .getByTestId('current-city')
            .or(page.locator('header').getByText(/nuevo\s*le[oó]n|monterrey|jalisco|guadalajara/i).first());
    }

    /**
     * Extrae el slug de ciudad y estado de la URL actual.
     * Ejemplo: /florerias-nuevo-leon/monterrey → { state: 'nuevo-leon', city: 'monterrey' }
     */
    getCityFromUrl() {
        const url = this.page.url();
        const match = url.match(/\/florerias-([^/]+)\/([^/?#]+)/);
        if (!match) return null;
        return { state: match[1], city: match[2] };
    }

    /**
     * Verifica si el botón de ciudad está visible en el header del catálogo.
     * Devuelve true si está disponible, false si no existe en la UI actual.
     */
    async isHeaderLocationButtonVisible() {
        const button = await this.getHeaderLocationButton();
        return Boolean(button);
    }

    /**
     * Abre el diálogo de selección de ciudad desde el header del catálogo.
     * Lanza error si el botón no está disponible en la página actual.
     */
    async openLocationDialog() {
        const headerLocationButton = await this.getHeaderLocationButton();

        expect(
            headerLocationButton,
            'No se encontró un botón de cambio de ciudad visible en el catálogo'
        ).toBeTruthy();

        await expect(
            headerLocationButton,
            'El botón de cambio de ciudad no es visible en el header del catálogo'
        ).toBeVisible({ timeout: 10000 });

        await headerLocationButton.click();

        await expect(
            this.dialog,
            'El diálogo de selección de ciudad no apareció al hacer clic en el selector'
        ).toBeVisible({ timeout: 10000 });
    }

    async getHeaderLocationButton() {
        for (const candidate of this.headerLocationButtonCandidates) {
            const visible = await candidate.isVisible({ timeout: 2000 }).catch(() => false);
            if (visible) return candidate;
        }
        return null;
    }

    /**
     * Selecciona estado y ciudad dentro del diálogo abierto y confirma con "Ver regalos".
     * @param {string} state - Nombre completo del estado (ej. "Jalisco")
     * @param {string} city  - Nombre completo de la ciudad (ej. "Guadalajara")
     */
    async selectLocationInDialog(state, city) {
        // Estado
        await this.dialogStateInput.click();
        const stateOverlay = this.page.locator('.v-overlay__content:visible').last();
        const stateOption = stateOverlay.locator('.v-list-item-title').filter({ hasText: state }).first();
        await stateOption.waitFor({ state: 'visible', timeout: 10000 });
        await stateOption.click();

        // Ciudad
        await this.dialogCityInput.click();
        const cityOverlay = this.page.locator('.v-overlay__content:visible').last();
        const cityOption = cityOverlay.locator('.v-list-item-title').filter({ hasText: city }).first();
        await cityOption.waitFor({ state: 'visible', timeout: 10000 });
        await cityOption.click();

        // Confirmar
        await expect(
            this.dialogConfirmButton,
            'El boton de confirmacion del dialogo de ubicacion deberia estar habilitado despues de seleccionar estado y ciudad'
        ).toBeEnabled({ timeout: 5000 });
        await this.dialogConfirmButton.click();

        console.log(`   ✅ Location selected in dialog: ${state} > ${city}`);
    }
}

module.exports = { LocationSelector, LOCATION_MONTERREY, LOCATION_GUADALAJARA };
