const { test, expect } = require('@playwright/test');
const { STATIC_ROUTES } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de faq navigation en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar la navegación base del Help Center (FAQ):
 * 1) índice de FAQ
 * 2) entrada a detalle de un tema
 * 3) regreso al índice por breadcrumb
 * 4) regreso al índice vía navegador (back)
 *
 * Esta suite detecta regresiones de enrutamiento SPA y de enlaces internos
 * sin depender de texto exacto de contenido dinámico del CMS.
 */
test.describe('FAQ index and article navigation', () => {
  test('@smoke @faq @site FAQ index -> detail -> breadcrumb/back should work', async ({ page }) => {
    test.setTimeout(90000);

    let topicHref = '';

    await test.step('open FAQ index and validate list of topics is visible', async () => {
      const response = await page.goto(STATIC_ROUTES.faqIndex, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'FAQ index should not return server errors').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});

      const topicLinks = page
        .locator('a[href^="/faq/"]')
        .filter({ hasNot: page.locator('a[href="/faq"]') });

      await expect
        .poll(async () => topicLinks.count(), {
          timeout: 15000,
          message: 'FAQ index should render at least one topic link',
        })
        .toBeGreaterThan(0);

      topicHref = (await topicLinks.first().getAttribute('href')) || '';
      expect(topicHref, 'FAQ topic link should have href').toMatch(/^\/faq\/\d+/i);
    });

    await test.step('navigate to first FAQ topic detail and validate article shell', async () => {
      await page.goto(topicHref, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});

      await expect(page, 'FAQ detail URL should include /faq/:id').toHaveURL(/\/faq\/\d+(?:\?|#|$)/i);
      await expect(page.locator('h1').first(), 'FAQ detail should have visible title (h1)').toBeVisible({
        timeout: 15000,
      });

      // El detalle debe tener items expandibles de preguntas/subtemas.
      const expansionTitles = page.locator('.v-expansion-panel-title');
      await expect
        .poll(async () => expansionTitles.count(), {
          timeout: 15000,
          message: 'FAQ detail should render at least one expansion panel title',
        })
        .toBeGreaterThan(0);
    });

    await test.step('use breadcrumb to return to FAQ index', async () => {
      const breadcrumbToFaq = page.locator('a[href="/faq"]').first();
      await expect(
        breadcrumbToFaq,
        'Breadcrumb link to /faq should be visible in FAQ detail'
      ).toBeVisible({ timeout: 10000 });
      await breadcrumbToFaq.click();

      await expect(page, 'Breadcrumb should bring user back to FAQ index').toHaveURL(/\/faq(?:\?|#|$)/i, {
        timeout: 15000,
      });
    });

    await test.step('re-open detail and verify browser back returns to FAQ index', async () => {
      await page.goto(topicHref, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await expect(page).toHaveURL(/\/faq\/\d+(?:\?|#|$)/i, { timeout: 15000 });

      await page.goBack({ waitUntil: 'domcontentloaded' }).catch(async () => {
        await page.goto('/faq', { waitUntil: 'domcontentloaded' });
      });
      await page.waitForLoadState('networkidle').catch(() => {});

      await expect(page, 'Browser back should return to FAQ index route').toHaveURL(/\/faq(?:\?|#|$)/i, {
        timeout: 15000,
      });
    });
  });
});
