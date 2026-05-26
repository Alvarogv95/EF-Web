const { test, expect } = require('@playwright/test');
const t = require('../../../helpers/storefront.testids');
const { authenticateClientSession } = require('../../helpers/clients-auth.helper');
const {
  closeVisibleDialog,
  gotoPath,
  hasHardErrorScreen,
} = require('../../helpers/clients-deep-functional.helper');

async function waitForClientApi(page, urlPattern, action) {
  const responsePromise = page.waitForResponse(
    response => urlPattern.test(response.url()) && response.request().method() === 'GET',
    { timeout: 20000 }
  ).catch(() => null);

  await action();
  return responsePromise;
}

async function parseJsonResponse(response) {
  if (!response) return null;
  return response.json().catch(() => null);
}

async function assertAuthenticatedClientsPage(page, pathRegex) {
  await expect(page, 'La ruta autenticada de cliente debe permanecer cargada').toHaveURL(pathRegex, {
    timeout: 15000,
  });
  await expect(page.getByTestId(t.auth.userMenuActivator), 'El shell autenticado debe seguir visible').toBeVisible({
    timeout: 15000,
  });
  expect(await hasHardErrorScreen(page), 'La pantalla no debe renderizar 404/502').toBe(false);
}

test.describe('Clients rewards and coupons coverage', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run clients rewards/coupons regressions.'
    );

    await authenticateClientSession(page, {
      userMenuTestId: t.auth.userMenuActivator,
      timeout: 15000,
    });
  });

  // Objetivo:
  // Validar que Programa de puntos cargue para un usuario autenticado, muestre balance,
  // instrucciones e historial sin romper el contrato de API ni la sesión del cliente.
  test('@regression @clients @rewards programa de puntos should render balance and history contract', async ({ page }) => {
    test.setTimeout(90000);

    let rewardsResponse;
    let rewardsBody;

    await test.step('abrir programa de puntos y validar contrato principal', async () => {
      rewardsResponse = await waitForClientApi(page, /\/api\/customer\/rewards|\/customer\/rewards/i, async () => {
        const response = await gotoPath(page, '/clients/rewards');
        expect(response?.status(), 'La ruta /clients/rewards no debe responder error de servidor').toBeLessThan(500);
      });

      if (rewardsResponse) {
        expect(rewardsResponse.status(), 'El API de rewards no debe responder error de servidor').toBeLessThan(500);
        rewardsBody = await parseJsonResponse(rewardsResponse);
      }

      await assertAuthenticatedClientsPage(page, /\/clients\/rewards(?:\/)?(?:\?|#|$)/i);
      await expect(page.getByRole('heading', { name: /programa de puntos/i }).first()).toBeVisible({
        timeout: 15000,
      });
      await expect(page.locator('span:visible').filter({ hasText: /\d+\s*\/\s*\d+\s*pts/i }).first(), 'La vista debe mostrar balance de puntos').toBeVisible({
        timeout: 15000,
      });
      await expect(page.getByRole('button', { name: /historial/i }).first(), 'Debe existir acceso a historial').toBeVisible({
        timeout: 15000,
      });
      await expect(page.getByText(/cat[aá]logo|enviar|compra|puntos/i).first(), 'La vista debe mostrar instrucciones o CTA de programa').toBeVisible({
        timeout: 15000,
      });
    });

    await test.step('abrir historial y validar respuesta de puntos', async () => {
      const pointsResponse = await waitForClientApi(page, /\/api\/customer\/points|\/customer\/points/i, async () => {
        await page.getByRole('button', { name: /historial/i }).first().click();
      });

      if (pointsResponse) {
        expect(pointsResponse.status(), 'El API de historial de puntos no debe responder error de servidor').toBeLessThan(500);
        const pointsBody = await parseJsonResponse(pointsResponse);
        expect(
          Array.isArray(pointsBody?.history?.items) || pointsBody === null,
          'El historial debe responder con arreglo de items o un cuerpo tolerable cuando no hay datos'
        ).toBe(true);
      }

      const dialog = page.getByRole('dialog').last();
      await expect(dialog, 'El historial debe abrirse en modal').toBeVisible({ timeout: 15000 });
      await expect(dialog.getByText(/historial/i).first(), 'El modal debe indicar que es historial').toBeVisible({
        timeout: 15000,
      });
      await closeVisibleDialog(page);
      await assertAuthenticatedClientsPage(page, /\/clients\/rewards(?:\/)?(?:\?|#|$)/i);
    });

    await test.step('validar estructura mínima del API de rewards cuando está disponible', async () => {
      if (!rewardsBody) return;

      const couponBuckets = ['assigned', 'rewards', 'used', 'expired'];
      const hasKnownBucket = couponBuckets.some(bucket => Object.prototype.hasOwnProperty.call(rewardsBody, bucket));
      expect(
        hasKnownBucket || Object.prototype.hasOwnProperty.call(rewardsBody, 'rewards'),
        'Rewards debe exponer buckets de cupones/recompensas esperados por la UI'
      ).toBe(true);
    });
  });

  // Objetivo:
  // Validar que Mis cupones cargue las pestañas principales para un usuario autenticado
  // y permita cambiar entre disponibles, usados y expirados sin errores visuales ni de API.
  test('@regression @clients @coupon mis cupones should render available used and expired sections', async ({ page }) => {
    test.setTimeout(90000);

    let couponsBody;

    await test.step('abrir mis cupones y validar carga inicial', async () => {
      const couponsResponse = await waitForClientApi(page, /\/api\/customer\/rewards|\/customer\/rewards/i, async () => {
        const response = await gotoPath(page, '/clients/coupons');
        expect(response?.status(), 'La ruta /clients/coupons no debe responder error de servidor').toBeLessThan(500);
      });

      if (couponsResponse) {
        expect(couponsResponse.status(), 'El API usado para cupones no debe responder error de servidor').toBeLessThan(500);
        couponsBody = await parseJsonResponse(couponsResponse);
      }

      await assertAuthenticatedClientsPage(page, /\/clients\/coupons(?:\/)?(?:\?|#|$)/i);
      await expect(page.getByText(/^Mis cupones$/i).first(), 'La página debe mostrar título de cupones').toBeVisible({
        timeout: 15000,
      });
    });

    const couponSections = [
      /disponibles?/i,
      /usados?/i,
      /expirados?|vencidos?/i,
    ];

    for (const sectionLabel of couponSections) {
      await test.step(`validar pestaña de cupones ${sectionLabel}`, async () => {
        const sectionTab = page.getByText(sectionLabel).first();
        await expect(sectionTab, `La pestaña ${sectionLabel} debe estar visible`).toBeVisible({ timeout: 15000 });
        await sectionTab.click();
        await page.waitForLoadState('networkidle').catch(() => {});

        await assertAuthenticatedClientsPage(page, /\/clients\/coupons(?:\/)?(?:\?|#|$)/i);

        const hasCouponCard = await page.getByText(/c[oó]digo/i).first().isVisible().catch(() => false);
        const hasEmptyState = await page
          .getByText(/no tienes|no hay|a[uú]n no|programa de puntos|cup[oó]n/i)
          .first()
          .isVisible()
          .catch(() => false);

        expect(
          hasCouponCard || hasEmptyState,
          'Cada pestaña debe mostrar tarjetas de cupón o un estado vacío entendible'
        ).toBe(true);
      });
    }

    await test.step('validar estructura mínima de buckets de cupones cuando la API responde', async () => {
      if (!couponsBody) return;

      for (const bucket of ['assigned', 'rewards', 'used', 'expired']) {
        const bucketValue = couponsBody[bucket];
        expect(
          bucketValue === undefined || Array.isArray(bucketValue?.items),
          `El bucket ${bucket} debe exponer items como arreglo cuando existe`
        ).toBe(true);
      }
    });
  });
});
