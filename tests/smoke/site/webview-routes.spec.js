const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de webview routes en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Cubrir rutas webview del storefront para detectar regresiones de routing/render.
 *
 * Nota de datos:
 * - Text/Image customizer hoy pueden correr en QA con el SKU 19066.
 * - Cookie customizer sigue necesitando un SKU confirmado porque varios
 *   candidatos conocidos terminan hidratando en la 404 del storefront.
 */

const DEFAULT_TEXT_AND_IMAGE_WEBVIEW_SKU = '19066';

function hasHardError(page) {
  return Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]).then(([has404, has502]) => has404 || has502);
}

function resolveTextAndImageSku() {
  return process.env.WEBVIEW_PRODUCT_SKU || DEFAULT_TEXT_AND_IMAGE_WEBVIEW_SKU;
}

test.describe('Webview routes smoke', () => {
  test('@smoke @site paypal capture webview route should load without hard errors', async ({ page }) => {
    test.setTimeout(45000);

    const response = await page.goto('/webview/order/paypal/capture', {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status(), 'PayPal capture webview should not return server errors').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'PayPal capture webview should not render 404/502 page').toBe(false);
  });

  test('@smoke @site text customizer webview route should render with valid SKU', async ({ page }) => {
    test.setTimeout(60000);
    const sku = resolveTextAndImageSku();

    const response = await page.goto(
      `/webview/text-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=false`,
      { waitUntil: 'domcontentloaded' }
    );
    expect(response?.status(), 'Text customizer route should not return server errors').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'Text customizer route should not render 404/502 page').toBe(false);

    await expect(
      page.getByRole('button', { name: /guardar|save/i }).first(),
      'Text customizer should render save button with a valid SKU'
    ).toBeVisible({ timeout: 15000 });
  });

  test('@smoke @site image customizer webview route should render with valid SKU', async ({ page }) => {
    test.setTimeout(60000);
    const sku = resolveTextAndImageSku();

    const response = await page.goto(
      `/webview/image-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=false`,
      { waitUntil: 'domcontentloaded' }
    );
    expect(response?.status(), 'Image customizer route should not return server errors').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'Image customizer route should not render 404/502 page').toBe(false);

    // Sin subir imagen: validamos shell de uploader/render base.
    const uploadInputVisible = await page.locator('input[type="file"]').first().isVisible().catch(() => false);
    const previewVisible = await page.locator('.image-customizer-preview').first().isVisible().catch(() => false);
    expect(
      uploadInputVisible || previewVisible,
      'Image customizer should render upload control or preview area with a valid SKU'
    ).toBe(true);
  });

  test('@smoke @site cookie customizer webview route should render with valid SKU', async ({ page }) => {
    test.setTimeout(60000);
    const sku = process.env.WEBVIEW_COOKIE_PRODUCT_SKU || process.env.WEBVIEW_PRODUCT_SKU;
    test.skip(
      !sku,
      'Set WEBVIEW_COOKIE_PRODUCT_SKU to enable cookie customizer smoke. QA currently hydrates known candidate SKUs into storefront 404.'
    );

    const response = await page.goto(
      `/webview/cookie-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=false`,
      { waitUntil: 'domcontentloaded' }
    );
    expect(response?.status(), 'Cookie customizer route should not return server errors').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const hardError = await hasHardError(page);
    expect(hardError, 'Cookie customizer route should not render 404/502 page').toBe(false);

    await expect(
      page.getByRole('button', { name: /guardar|save/i }).first(),
      'Cookie customizer should render save action with a valid SKU'
    ).toBeVisible({ timeout: 15000 });
  });
});
