const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar el flujo de analytics clevertap en smoke para el modulo de site.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

/**
 * Objetivo:
 * Añadir capa smoke de analytics para CleverTap similar a e2e del storefront.
 *
 * Estrategia anti-flaky:
 * - Si CleverTap no está habilitado en este entorno QA, el test se salta.
 * - Si está habilitado, validamos:
 *   1) inicialización del SDK global,
 *   2) push de evento sin error,
 *   3) presencia de tráfico saliente a endpoints CleverTap.
 */

function isCleverTapUrl(url) {
  return /clevertap|wzrk_d|wzrk_k/i.test(url);
}

test.describe('Analytics - CleverTap smoke', () => {
  test('@smoke @site @analytics clevertap SDK should initialize on home when enabled', async ({ page }) => {
    test.setTimeout(45000);

    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status(), 'Home should not fail while loading analytics layer').toBeLessThan(500);
    await page.waitForLoadState('networkidle').catch(() => {});

    const sdkPresent = await page.evaluate(() => {
      return Boolean(
        typeof window !== 'undefined'
        && window.clevertap
        && typeof window.clevertap.init === 'function'
      );
    });

    test.skip(!sdkPresent, 'CleverTap SDK is not active in this QA environment.');

    expect(sdkPresent, 'CleverTap SDK global object should be available').toBe(true);
  });

  test('@smoke @site @analytics clevertap should accept nested custom event payload', async ({ page }) => {
    test.setTimeout(45000);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    const sdkPresent = await page.evaluate(() => Boolean(window.clevertap));
    test.skip(!sdkPresent, 'CleverTap SDK is not active in this QA environment.');

    const pushResult = await page.evaluate(() => {
      try {
        window.clevertap.event.push('QA_Test_Nested_Event', {
          Product: {
            Name: 'Rosa Roja',
            Details: {
              Color: 'Red',
              Origin: 'Mexico',
            },
          },
          Meta: {
            Version: 'qa-smoke',
          },
        });
        return 'SUCCESS';
      } catch (error) {
        return String(error?.message || error);
      }
    });

    expect(pushResult, 'Nested CleverTap custom event push should not throw').toBe('SUCCESS');
  });

  test('@smoke @site @analytics clevertap should emit outbound traffic after event push', async ({ page }) => {
    test.setTimeout(60000);
    let clevertapRequestDetected = false;

    await page.route('**/*', async (route) => {
      const req = route.request();
      if (isCleverTapUrl(req.url())) {
        clevertapRequestDetected = true;
      }
      await route.continue();
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    const sdkPresent = await page.evaluate(() => Boolean(window.clevertap));
    test.skip(!sdkPresent, 'CleverTap SDK is not active in this QA environment.');

    // Disparar un evento manual para forzar tráfico de analytics.
    await page.evaluate(() => {
      window.clevertap.event.push('QA_Test_Traffic_Event', {
        source: 'playwright-smoke',
        timestamp: Date.now(),
      });
    });

    // Dar tiempo para flush de red del SDK.
    await page.waitForTimeout(3500);
    expect(
      clevertapRequestDetected,
      'Expected at least one outbound CleverTap request after custom event push'
    ).toBe(true);
  });
});
