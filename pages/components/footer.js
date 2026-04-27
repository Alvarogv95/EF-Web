const { expect } = require('@playwright/test');

// Links de navegación del footer — alineados con GET /api/cms/footer → sections[].items
// (Ayuda e información → Acerca de nosotros → Mi pedido). Actualizar si cambia el CMS.
const FOOTER_INFO_LINKS = [
    // Ayuda e información
    { text: 'Pedidos corporativos', href: 'https://enviaflores.com/servicios-y-eventos' },
    { text: 'Cobertura', href: 'https://enviaflores.com/cobertura' },
    { text: '¿Cómo comprar?', href: 'https://enviaflores.com/faq/16#12' },
    { text: 'Política de envío', href: 'https://www.enviaflores.com/faq/17#76' },
    { text: 'Agendar recordatorio', href: 'https://www.enviaflores.com/faq/19#35' },
    { text: 'Cupones de descuento', href: 'https://www.enviaflores.com/faq/25' },
    { text: 'Métodos de pago', href: 'https://enviaflores.com/faq/4#2' },
    { text: '¿Cómo afiliar tu florería?', href: 'https://enviaflores.com/faq/18#28' },
    { text: 'Términos y condiciones', href: 'https://www.enviaflores.com/faq/18#30' },
    // Acerca de nosotros
    { text: 'Blog', href: 'https://www.enviaflores.com/blog' },
    { text: '¿Quiénes somos?', href: 'https://www.enviaflores.com/faq/18#26' },
    { text: 'Garantía Enviaflores', href: 'https://www.enviaflores.com/faq/17#20' },
    { text: 'Comentarios y sugerencias', href: 'https://www.enviaflores.com/faq/22#57' },
    // Mi pedido
    { text: 'Estatus de mi pedido', href: 'https://www.enviaflores.com/faq/10#9' },
    { text: 'Facturación', href: 'https://www.enviaflores.com/faq/4#81' },
];

// Links de redes sociales del footer (sin texto, se identifican por href)
const FOOTER_SOCIAL_LINKS = [
    { name: 'WhatsApp', hrefPattern: /api\.whatsapp\.com/ },
    { name: 'Instagram', hrefPattern: /instagram\.com\/enviaflores/ },
    { name: 'Facebook', hrefPattern: /facebook\.com\/EnviaFlores/ },
    { name: 'TikTok', hrefPattern: /tiktok\.com\/@enviaflores/ },
    { name: 'Twitter/X', hrefPattern: /x\.com\/enviaflores/ },
];

class Footer {
    constructor(page) {
        this.page = page;

        // Contenedor principal del footer (clase expuesta por el SPA)
        this.container = page.locator('.app__footer');

        // Sección de links de información (desktop y mobile se duplican — usar first())
        this.infoLinks = this.container.locator('a').filter({
            hasText: /Pedidos corporativos|Cobertura|Cómo comprar|Política de envío|Agendar recordatorio|Cupones de descuento|Métodos de pago|afiliar tu florería|Términos|Blog|Quiénes somos|Garantía|Comentarios y sugerencias|Estatus|Facturación/i,
        });

        // Link de políticas de privacidad (ruta interna)
        this.privacyLink = this.container.locator('a[href*="/faq/18#29"]').first();

        // Links de redes sociales (se identifican por href, no por texto visible)
        this.whatsappLink = this.container.locator('a[href*="whatsapp"]').first();
        this.instagramLink = this.container.locator('a[href*="instagram.com/enviaflores"]').first();
        this.facebookLink = this.container.locator('a[href*="facebook.com/EnviaFlores"]').first();
        this.tiktokLink = this.container.locator('a[href*="tiktok.com/@enviaflores"]').first();
        this.twitterLink = this.container.locator('a[href*="x.com/enviaflores"]').first();

        // Copyright
        this.copyrightText = this.container.getByText(/Copyright.*EnviaFlores/i);

        // Texto de secciones
        this.sectionAyuda = this.container.getByText('Ayuda e información', { exact: true }).first();
        this.sectionAcerca = this.container.getByText('Acerca de nosotros', { exact: true }).first();
        this.sectionPedido = this.container.getByText('Mi pedido', { exact: true }).first();
        this.sectionContacto = this.container.getByText('Contáctanos', { exact: true }).first();
    }

    /**
     * Hace scroll hacia el footer para garantizar que el componente lazy
     * haya terminado de renderizarse antes de interactuar con él.
     * Usa window.scrollTo directo al fondo del documento — más rápido que
     * un loop incremental y compatible con todos los browsers.
     */
    async scrollIntoView() {
        await this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        // Esperar a que el footer sea visible (máx 10s)
        await this.container.waitFor({ state: 'visible', timeout: 10000 });
    }

    /**
     * Valida que el contenedor del footer sea visible en la página.
     */
    async validateVisible() {
        await expect(this.container, 'El footer debe ser visible en la página').toBeVisible({ timeout: 15000 });
    }

    /**
     * Valida que los 4 títulos de sección del footer estén visibles.
     */
    async validateSectionTitles() {
        await expect(this.sectionAyuda, 'Sección "Ayuda e información" debe ser visible').toBeVisible({ timeout: 5000 });
        await expect(this.sectionAcerca, 'Sección "Acerca de nosotros" debe ser visible').toBeVisible({ timeout: 5000 });
        await expect(this.sectionPedido, 'Sección "Mi pedido" debe ser visible').toBeVisible({ timeout: 5000 });
        await expect(this.sectionContacto, 'Sección "Contáctanos" debe ser visible').toBeVisible({ timeout: 5000 });
        console.log('   ✅ 4 secciones del footer visibles');
    }

    /**
     * Valida que todos los links de información tengan href correcto.
     */
    async validateInfoLinksHrefs() {
        for (const link of FOOTER_INFO_LINKS) {
            const locator = this.container.locator(`a[href="${link.href}"]`).first();
            await expect(
                locator,
                `El link "${link.text}" (${link.href}) debe existir en el footer`
            ).toHaveCount(1, { timeout: 5000 });
        }
        console.log(`   ✅ ${FOOTER_INFO_LINKS.length} links de información con href correcto`);
    }

    /**
     * Valida que los links de redes sociales estén presentes con href correcto.
     */
    async validateSocialLinks() {
        for (const social of FOOTER_SOCIAL_LINKS) {
            const locator = this.container.locator(`a[href*="${social.hrefPattern.source.replace(/\\\./g, '.').replace(/\//g, '').replace(/\^/g, '')}"]`).first();
            // Usamos una evaluación más flexible con regex
            const count = await this.container.locator('a').evaluateAll(
                (anchors, pattern) => anchors.filter(a => new RegExp(pattern).test(a.getAttribute('href') || '')).length,
                social.hrefPattern.source
            );
            expect(count, `El link de ${social.name} debe estar en el footer`).toBeGreaterThan(0);
        }
        console.log(`   ✅ ${FOOTER_SOCIAL_LINKS.length} links de redes sociales presentes`);
    }

    /**
     * Valida que el texto de copyright esté visible.
     */
    async validateCopyright() {
        await expect(this.copyrightText, 'El texto de copyright debe ser visible en el footer').toBeVisible({ timeout: 5000 });
        console.log('   ✅ Copyright visible');
    }
}

module.exports = { Footer, FOOTER_INFO_LINKS, FOOTER_SOCIAL_LINKS };
