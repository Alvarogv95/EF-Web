const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de home banner en smoke para el modulo de home.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar específicamente banners del home (principal y secundario):
 * - visibilidad de wrapper e imagen activa
 * - navegación del carrusel (siguiente/anterior)
 * - clickabilidad del banner activo
 *
 * Inspirado en los e2e del repo de storefront, adaptado a smoke estable para QA.
 */
const BANNERS = [
  {
    label: 'main banner desktop',
    selector: '.primary-banner',
    scrollY: 0,
    expectDialogOnClick: true,
  },
  {
    label: 'secondary banner desktop',
    selector: '.secondary-banner',
    scrollY: 1600,
    expectDialogOnClick: false,
  },
];

test.describe('Home banners smoke', () => {
  for (const bannerConfig of BANNERS) {
    test(`@smoke @home ${bannerConfig.label} should render and allow carousel navigation`, async ({ page }) => {
      test.setTimeout(60000);

      await test.step('open home and position viewport over banner', async () => {
        const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
        expect(response?.status(), 'Home should not return server error').toBeLessThan(500);
        await page.waitForLoadState('networkidle').catch(() => {});

        if (bannerConfig.scrollY > 0) {
          await page.evaluate((y) => window.scrollBy(0, y), bannerConfig.scrollY);
          await page.waitForTimeout(350);
        }
      });

      const banner = page.locator(bannerConfig.selector).first();
      const activeImage = banner.locator('.v-window-item--active img.banner__image').first();
      const btnNext = banner.getByRole('button', { name: /Ir a siguiente elemento/i }).first();
      const btnPrev = banner.getByRole('button', { name: /Regresar a anterior elemento/i }).first();

      await test.step('validate banner visibility and active image source', async () => {
        await expect(
          banner.locator('.banner__desktop-wrapper').first(),
          `Banner wrapper should be visible for ${bannerConfig.label}`
        ).toBeVisible({ timeout: 10000 });

        await expect(activeImage, 'Active banner image should be visible').toBeVisible({ timeout: 10000 });
        await expect(activeImage, 'Active banner image should have valid src').toHaveAttribute('src', /.+/);
      });

      await test.step('validate carousel next/previous controls', async () => {
        const hasNext = await btnNext.isVisible().catch(() => false);
        const hasPrev = await btnPrev.isVisible().catch(() => false);

        // Algunas variantes de CMS pueden tener un solo banner (sin controles).
        if (!hasNext || !hasPrev) {
          test.info().annotations.push({
            type: 'single-slide-banner',
            description: `${bannerConfig.label} does not expose next/prev controls in this run.`,
          });
          return;
        }

        const srcBefore = await activeImage.getAttribute('src');
        await btnNext.click();
        await expect(
          activeImage,
          'Carousel next should move to a different active image'
        ).not.toHaveAttribute('src', srcBefore || '', { timeout: 10000 });

        await btnPrev.click();
        await expect(
          activeImage,
          'Carousel previous should return to initial active image'
        ).toHaveAttribute('src', srcBefore || '', { timeout: 10000 });
      });

      await test.step('validate active banner is clickable', async () => {
        await activeImage.click({ timeout: 5000 }).catch(async () => {
          await activeImage.click({ force: true, timeout: 5000 });
        });

        if (bannerConfig.expectDialogOnClick) {
          const dialogVisible = await page.getByRole('dialog').first().isVisible({ timeout: 4000 }).catch(() => false);
          const urlChanged = !/\/(?:\?|#|$)/.test(new URL(page.url()).pathname);
          expect(
            dialogVisible || urlChanged,
            'Main banner click should open dialog or navigate'
          ).toBe(true);
        }
      });
    });
  }
});
