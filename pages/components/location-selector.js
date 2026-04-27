const { expect } = require('@playwright/test');
const t = require('../../helpers/storefront.testids');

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
                .filter({ hasNot: page.getByTestId(t.delivery.deliveryBlockActivator) })
                .first(),
            page
                .locator('header')
                .getByRole('button', { name: /enviar|ubicaci[oó]n|ciudad|nuevo\s*le[oó]n|jalisco|monterrey|guadalajara/i })
                .first(),
        ];

        // Diálogo "¿A dónde quieres enviar?" que aparece al hacer clic en el selector de ciudad
        this.dialog = page.locator('.v-dialog:visible');
        this.dialogStateInput = this.dialog.getByTestId(t.delivery.state);
        this.dialogCityInput = this.dialog.getByTestId(t.delivery.city);
        // En catalogo el CTA suele ser "Ver regalos", pero en carrito aparece como "Confirmar".
        this.dialogConfirmButton = this.dialog
            .getByTestId(t.delivery.searchItemsHome)
            .or(this.dialog.getByRole('button', { name: /ver regalos|confirmar/i }).first());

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
    async isHeaderLocationButtonVisible(timeout = 12000) {
        const button = await this.getHeaderLocationButton({ timeout });
        return Boolean(button);
    }

    /**
     * Abre el diálogo de selección de ciudad desde el header del catálogo.
     * Lanza error si el botón no está disponible en la página actual.
     */
    async openLocationDialog() {
        const headerLocationButton = await this.getHeaderLocationButton({ timeout: 15000 });

        expect(
            headerLocationButton,
            'No se encontró un botón de cambio de ciudad visible en el catálogo'
        ).toBeTruthy();

        await expect(
            headerLocationButton,
            'El botón de cambio de ciudad no es visible en el header del catálogo'
        ).toBeVisible({ timeout: 10000 });

        const dialogOpened = await this.tryOpenDialogFromButton(headerLocationButton);
        if (dialogOpened) {
            return;
        }

        // Reintento: en algunas corridas el primer click no abre el diálogo por re-render del header.
        await this.page.keyboard.press('Escape').catch(() => {});
        await this.page.waitForTimeout(300).catch(() => {});

        const retryButton = await this.getHeaderLocationButton({ timeout: 6000 });
        if (retryButton) {
            const openedOnRetry = await this.tryOpenDialogFromButton(retryButton);
            if (openedOnRetry) {
                return;
            }
        }

        await expect(
            this.dialog,
            'El diálogo de selección de ciudad no apareció al hacer clic en el selector'
        ).toBeVisible({ timeout: 10000 });
    }

    async getHeaderLocationButton({ timeout = 12000 } = {}) {
        const startedAt = Date.now();

        while (Date.now() - startedAt < timeout) {
            // Asegura estado estable antes de buscar controles que llegan por hidratación.
            await this.page.waitForLoadState('domcontentloaded', { timeout: 2000 }).catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 2000 }).catch(() => {});
            await this.page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});

            for (const candidate of this.headerLocationButtonCandidates) {
                const visible = await candidate.isVisible({ timeout: 700 }).catch(() => false);
                if (visible) return candidate;
            }

            await this.page.waitForTimeout(300).catch(() => {});
        }

        return null;
    }

    async tryOpenDialogFromButton(buttonLocator) {
        await buttonLocator.scrollIntoViewIfNeeded().catch(() => {});
        await buttonLocator.click({ timeout: 5000 }).catch(async () => {
            await buttonLocator.click({ force: true, timeout: 5000 }).catch(() => {});
        });

        const visible = await this.dialog.isVisible({ timeout: 3000 }).catch(() => false);
        return visible;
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
