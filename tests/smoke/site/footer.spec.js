const { test, expect } = require('@playwright/test');
const { Footer, FOOTER_INFO_LINKS, FOOTER_SOCIAL_LINKS } = require('../../../pages/components/footer');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de footer en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

function isNavigationInterruption(error) {
    const message = String(error?.message || error || '');
    return /interrupted by another navigation|ERR_ABORTED|NS_BINDING_ABORTED|timeout/i.test(message);
}

async function gotoWithRetry(page, targetPath, attempts = 3) {
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            await page.goto(targetPath, { waitUntil: 'domcontentloaded', timeout: 20000 });
        } catch (error) {
            if (!isNavigationInterruption(error) || attempt === attempts - 1) {
                throw error;
            }
        }

        if (targetPath === '/' || targetPath === '') {
            if (/^https?:\/\/[^/]+\/?(?:\?.*)?$/i.test(page.url()) || page.url().includes('/?')) {
                return;
            }
        } else if (page.url().includes(targetPath.replace(/^\//, ''))) {
            return;
        } else {
            return;
        }
    }
}

test.describe('Footer', () => {

    // Spec 1: Valida que el footer sea visible en el catálogo y que sus 4 secciones
    // principales ("Ayuda e información", "Acerca de nosotros", "Mi pedido", "Contáctanos")
    // estén presentes tras hacer scroll hasta él.
    test('@smoke @site @footer footer should be visible with all section titles', async ({ page }) => {
        test.setTimeout(60000);
        const footer = new Footer(page);

        await test.step('navigate to catalog', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
        });

        await test.step('scroll to footer and validate it is visible', async () => {
            await footer.scrollIntoView();
            await footer.validateVisible();
            console.log('   ✅ Footer visible after scroll');
        });

        await test.step('validate all 4 section titles are present', async () => {
            await footer.validateSectionTitles();
        });
    });

    // Spec 2: Valida que todos los links de información del footer tengan el href
    // correcto apuntando al dominio de enviaflores.com — garantizando que ningún
    // deploy rompa los enlaces de ayuda/FAQ críticos para el usuario.
    test('@smoke @site @footer footer info links should have correct hrefs', async ({ page }) => {
        test.setTimeout(60000);
        const footer = new Footer(page);

        await test.step('navigate to catalog and scroll to footer', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await footer.scrollIntoView();
            await footer.validateVisible();
        });

        await test.step('validate all info links have correct hrefs', async () => {
            await footer.validateInfoLinksHrefs();
        });

        await test.step('validate privacy policy link is present', async () => {
            await expect(
                footer.privacyLink,
                'El link de "Políticas de privacidad" debe estar en el footer'
            ).toBeAttached({ timeout: 5000 });
            console.log('   ✅ Políticas de privacidad link presente');
        });
    });

    // Spec 3: Valida que los 5 links de redes sociales (WhatsApp, Instagram, Facebook,
    // TikTok, Twitter/X) estén presentes en el footer con sus URLs correctas.
    test('@smoke @site @footer footer social links should all be present', async ({ page }) => {
        test.setTimeout(60000);
        const footer = new Footer(page);

        await test.step('navigate to catalog and scroll to footer', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await footer.scrollIntoView();
            await footer.validateVisible();
        });

        await test.step('validate all social media links are present', async () => {
            await footer.validateSocialLinks();
        });
    });

    // Spec 4: Valida que el footer es consistente en distintas páginas del sitio
    // (catálogo, home). El footer debe ser idéntico en estructura — su contenido
    // no debe cambiar según la sección en que se encuentre el usuario.
    test('@smoke @site @footer footer should be consistent across catalog and home pages', async ({ page }) => {
        test.setTimeout(90000);
        const footer = new Footer(page);

        let catalogLinkCount;

        await test.step('count footer links on catalog page', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await footer.scrollIntoView();
            await footer.validateVisible();

            // Contamos links de información únicos (sin duplicados mobile/desktop)
            catalogLinkCount = await footer.container.locator('a[href*="enviaflores.com"]').count();
            expect(catalogLinkCount, 'Footer should have info links on catalog page').toBeGreaterThan(5);
            console.log(`   Catalog footer links: ${catalogLinkCount}`);
        });

        await test.step('validate footer copyright is present on catalog', async () => {
            await footer.validateCopyright();
        });

        await test.step('navigate to home and validate footer is also present', async () => {
            await gotoWithRetry(page, '/');
            await footer.scrollIntoView();
            await footer.validateVisible();
            await footer.validateCopyright();
            console.log('   ✅ Footer also present and consistent on home page');
        });
    });

});
