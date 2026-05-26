const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de home differentiators en smoke para el modulo de home.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Validar específicamente la sección de diferenciadores del home:
 * - título del bloque
 * - 3 títulos de subtema
 * - 3 imágenes con src válido
 * - 3 descripciones con texto visible
 *
 * Alineado con la intención del e2e de storefront para diferenciadores.
 */
const SELECTORS = {
  mainTitle: 'h2.text-center.px-4.title-xs-semibold.text-black-primary',
  topicTitle: 'h3.mb-1.body-1-semibold.text-black-primary',
  topicImage: 'img.w-100.d-block.pa-2',
  topicDescription: 'p.body-2-regular.text-black-primary',
};

const EXPECTED_DIFFERENTIATORS = 3;

test.describe('Home differentiators smoke', () => {
  test('@smoke @home differentiators block should render all critical elements', async ({ page }) => {
    test.setTimeout(60000);

    await test.step('open home and wait for marketing content', async () => {
      const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'Home should not return server error').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});
    });

    await test.step('validate main differentiators title', async () => {
      const title = page.locator(SELECTORS.mainTitle).first();
      await title.scrollIntoViewIfNeeded();
      await expect(title, 'Differentiators title should be visible').toBeVisible({ timeout: 10000 });
      await expect(title, 'Differentiators title should have text').toHaveText(/.+/);
    });

    await test.step('validate differentiator topic titles', async () => {
      const titles = page.locator(SELECTORS.topicTitle);
      await expect
        .poll(async () => titles.count(), {
          timeout: 10000,
          message: 'Differentiators should render topic titles',
        })
        .toBeGreaterThanOrEqual(EXPECTED_DIFFERENTIATORS);

      for (let index = 0; index < EXPECTED_DIFFERENTIATORS; index++) {
        const item = titles.nth(index);
        await expect(item, `Differentiator title #${index + 1} should be visible`).toBeVisible({ timeout: 10000 });
        await expect(item, `Differentiator title #${index + 1} should have text`).toHaveText(/.+/);
      }
    });

    await test.step('validate differentiator images are visible with src', async () => {
      const images = page.locator(SELECTORS.topicImage);
      await expect
        .poll(async () => images.count(), {
          timeout: 10000,
          message: 'Differentiators should render images',
        })
        .toBeGreaterThanOrEqual(EXPECTED_DIFFERENTIATORS);

      for (let index = 0; index < EXPECTED_DIFFERENTIATORS; index++) {
        const image = images.nth(index);
        await expect(image, `Differentiator image #${index + 1} should be visible`).toBeVisible({ timeout: 10000 });
        await expect(image, `Differentiator image #${index + 1} should have src`).toHaveAttribute('src', /.+/);
      }
    });

    await test.step('validate differentiator descriptions are visible with text', async () => {
      const descriptions = page.locator(SELECTORS.topicDescription);
      await expect
        .poll(async () => descriptions.count(), {
          timeout: 10000,
          message: 'Differentiators should render description paragraphs',
        })
        .toBeGreaterThanOrEqual(EXPECTED_DIFFERENTIATORS);

      for (let index = 0; index < EXPECTED_DIFFERENTIATORS; index++) {
        const item = descriptions.nth(index);
        await expect(item, `Differentiator description #${index + 1} should be visible`).toBeVisible({ timeout: 10000 });
        await expect(item, `Differentiator description #${index + 1} should have text`).toHaveText(/.+/);
      }
    });
  });
});
