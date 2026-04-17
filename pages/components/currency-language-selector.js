const { expect } = require('@playwright/test');
const t = require('../../helpers/storefront.testids');

/**
 * POM para el selector de moneda e idioma del header.
 *
 * El botón activador abre un panel (Vuetify menu) con dos secciones:
 *   - Moneda: radios $ MXN pesos / $ USD dólares / € EUR euros
 *   - Idioma: radios Español / Spanish | English
 *
 * El cambio se confirma con el botón "Aplicar" / "Apply" (cambia al idioma
 * seleccionado antes de aplicar). El panel se cierra automáticamente al aplicar.
 *
 * Texto del botón activador según preferencias activas (ejemplos):
 *   "Español $MXN"          (defaults)
 *   "Español $ USD dólares" (moneda USD, idioma español)
 *   "English $MXN"          (idioma inglés, moneda MXN)
 *   "English $ USD dólares" (ambos cambiados)
 */
class CurrencyLanguageSelector {
    constructor(page) {
        this.page = page;

        // El botón siempre contiene el código de moneda activo (MXN / USD / EUR)
        // y está dentro del <header>, lo que lo distingue de otros elementos con precios.
        this.activatorBtn = page
            .locator('header')
            .getByRole('button')
            .filter({ hasText: /MXN|USD|EUR/ })
            .first();

        // Overlay del panel de preferencias. Se filtra por "Moneda" (sección siempre
        // presente en el panel, independientemente del idioma activo al abrir).
        this.menu = page
            .locator('.v-overlay--active')
            .filter({ hasText: /Moneda|Currency/ })
            .first();

        // Títulos de sección (texto exacto; varía según idioma activo al abrir el panel)
        this.currencySectionLabel = this.menu.getByText(/^Moneda$|^Currency$/);
        this.languageSectionLabel = this.menu.getByText(/^Idioma$|^Language$/);

        // Radios de moneda — identificados por aria-label definido en el markup
        this.mxnRadio = page.getByLabel('$ MXN pesos');
        this.usdRadio = page.getByLabel('$ USD dólares');
        this.eurRadio = page.getByLabel('€ EUR euros');

        // Radios de idioma
        this.spanishRadio = page.getByLabel('Español / Spanish');
        this.englishRadio = page.getByTestId(t.locale.english).or(page.getByLabel('English'));

        // Botón de confirmación. El texto cambia a "Apply" si el idioma seleccionado
        // es English (antes de aplicar), por eso se usan ambas variantes.
        this.applyBtn = page
            .locator('.v-overlay--active')
            .getByRole('button', { name: /^Aplicar$|^Apply$/i });

        // Código de moneda visible en tarjetas de catálogo (e.g. "mxn", "usd", "eur")
        this.firstCurrencyCode = page.locator('.currency__code').first();
    }

    // --- Acciones ---

    /**
     * Abre el panel de preferencias haciendo click en el botón activador.
     * Espera a que el menú sea visible antes de devolver el control.
     */
    async open() {
        await expect(
            this.activatorBtn,
            'El botón selector de moneda/idioma debe ser visible en el header'
        ).toBeVisible({ timeout: 10000 });

        await this.activatorBtn.click();

        await expect(
            this.menu,
            'El panel de preferencias debe aparecer tras hacer click en el botón'
        ).toBeVisible({ timeout: 5000 });
    }

    /**
     * Selecciona una opción de moneda en el panel (debe estar abierto).
     * @param {'MXN'|'USD'|'EUR'} code
     */
    async selectCurrency(code) {
        const radios = { MXN: this.mxnRadio, USD: this.usdRadio, EUR: this.eurRadio };
        const radio = radios[code];
        if (!radio) {
            throw new Error(`Moneda no reconocida: "${code}". Valores válidos: MXN, USD, EUR.`);
        }
        await radio.click();
    }

    /**
     * Selecciona un idioma en el panel (debe estar abierto).
     * @param {'es'|'en'} lang
     */
    async selectLanguage(lang) {
        const radios = { es: this.spanishRadio, en: this.englishRadio };
        const radio = radios[lang];
        if (!radio) {
            throw new Error(`Idioma no reconocido: "${lang}". Valores válidos: es, en.`);
        }
        await radio.click();
    }

    /**
     * Confirma la selección haciendo click en "Aplicar" / "Apply" y espera
     * a que el panel se cierre.
     */
    async apply() {
        await this.applyBtn.click();
        // El panel se cierra automáticamente al aplicar
        await this.menu.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
        await this.page.waitForTimeout(500);
    }

    /**
     * Atajo: abre el panel, selecciona moneda e idioma y aplica en un solo paso.
     * @param {'MXN'|'USD'|'EUR'} currencyCode
     * @param {'es'|'en'} lang
     */
    async set(currencyCode, lang) {
        await this.open();
        await this.selectCurrency(currencyCode);
        await this.selectLanguage(lang);
        await this.apply();
    }

    // --- Getters de estado ---

    /** Devuelve el texto visible del botón activador (e.g. "Español $MXN"). */
    async getActivatorText() {
        return ((await this.activatorBtn.textContent().catch(() => '')) || '').trim();
    }
}

module.exports = { CurrencyLanguageSelector };
