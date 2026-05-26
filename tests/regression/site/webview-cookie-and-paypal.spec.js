const { test, expect } = require('@playwright/test');

async function installNativeBridgeCapture(page) {
  await page.addInitScript(() => {
    window.__efNativeMessages = [];

    window.webkit = {
      messageHandlers: {
        observer: {
          postMessage(data) {
            window.__efNativeMessages.push(data);
          },
        },
      },
    };

    window.JSBridge = {
      showMessageInNative(data) {
        window.__efNativeMessages.push(data);
      },
    };
  });
}

async function clearCustomizerIndexedDb(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => new Promise((resolve) => {
    const deleteRequest = window.indexedDB.deleteDatabase('enviaflores');
    deleteRequest.onsuccess = () => resolve();
    deleteRequest.onerror = () => resolve();
    deleteRequest.onblocked = () => resolve();
  }));
}

async function mockCustomizationPreviewUpload(page) {
  let uploadCounter = 0;

  await page.route('**/api/product/customization-preview', async (route) => {
    uploadCounter += 1;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        uuid: `qa-cookie-preview-${uploadCounter}`,
        src: `https://qa.enviaflores.test/cookie-preview-${uploadCounter}.png`,
      }),
    });
  });
}

async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

async function openCookieCustomizer(page, sku, persistentCustomization) {
  const response = await page.goto(
    `/webview/cookie-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=${persistentCustomization}&platform=ios`,
    { waitUntil: 'domcontentloaded' }
  );

  expect(response?.status(), 'El webview de cookies no debe responder error de servidor').toBeLessThan(500);
  await page.waitForLoadState('networkidle').catch(() => {});
  expect(await hasHardError(page), 'El webview de cookies no debe renderizar 404/502').toBe(false);
}

async function waitForNativePayload(page) {
  await page.waitForFunction(() => window.__efNativeMessages?.length > 0, null, { timeout: 30000 });

  return page.evaluate(() => {
    const rawMessage = window.__efNativeMessages.at(-1);
    return typeof rawMessage === 'string' ? JSON.parse(rawMessage) : rawMessage;
  });
}

async function readCookieCustomizationFromIndexedDb(page, sku) {
  return page.evaluate(
    productSku => new Promise((resolve) => {
      const openRequest = window.indexedDB.open('enviaflores', 1);

      openRequest.onerror = () => resolve(null);
      openRequest.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('ef-customizations')) {
          db.createObjectStore('ef-customizations', { autoIncrement: true });
        }
      };

      openRequest.onsuccess = (event) => {
        const db = event.target.result;
        const transaction = db.transaction(['ef-customizations'], 'readonly');
        const objectStore = transaction.objectStore('ef-customizations');
        const getRequest = objectStore.get(2);

        getRequest.onerror = () => resolve(null);
        getRequest.onsuccess = () => {
          const storedValue = getRequest.result?.[productSku];
          const firstCookie = storedValue?.data?.cookies?.[0];

          resolve(storedValue ? {
            hasSku: true,
            sameDesign: storedValue.data?.sameDesign,
            cookieCount: storedValue.data?.cookies?.length || 0,
            text: firstCookie?.text?.text,
            hasPreview: Boolean(firstCookie?.preview),
          } : null);
        };
      };
    }),
    sku
  );
}

test.describe('Webview cookie customizer and PayPal contracts', () => {
  test.beforeEach(async ({ page }) => {
    await installNativeBridgeCapture(page);
  });

  // Objetivo:
  // Validar que el personalizador de galletas guarde texto, genere payload nativo
  // y restaure la personalización desde IndexedDB sin depender de un SKU productivo.
  test('@regression @site @webview @customizer cookie customizer should send native payload and restore saved cookie text', async ({ page }) => {
    test.setTimeout(120000);

    const sku = process.env.WEBVIEW_COOKIE_PRODUCT_SKU;
    test.skip(
      !sku,
      'Set WEBVIEW_COOKIE_PRODUCT_SKU with an active cookie_printing product. No active cookie customizer SKU was found automatically in QA.'
    );

    const customText = `QA Cookie ${Date.now() % 10000}`;

    await mockCustomizationPreviewUpload(page);
    await clearCustomizerIndexedDb(page);

    await test.step('capturar texto de galleta y guardar personalización', async () => {
      await openCookieCustomizer(page, sku, 'false');

      const sameDesignSwitch = page.locator('input[type="checkbox"]').first();
      if (await sameDesignSwitch.isVisible().catch(() => false)) {
        const checked = await sameDesignSwitch.isChecked().catch(() => false);
        if (!checked) {
          await sameDesignSwitch.click({ force: true }).catch(() => {});
        }
      }

      const textArea = page.locator('textarea').first();
      await expect(textArea, 'El webview de cookies debe exponer campo de texto').toBeVisible({ timeout: 20000 });
      await textArea.fill(customText);

      await expect
        .poll(async () => {
          const storedText = await textArea.inputValue().catch(() => '');
          return storedText === customText;
        }, {
          timeout: 10000,
          message: 'El texto personalizado debe quedar capturado antes de guardar',
        })
        .toBe(true);

      const saveButton = page.getByRole('button', { name: /guardar|save/i }).last();
      await expect(saveButton, 'El webview de cookies debe permitir guardar').toBeVisible({ timeout: 15000 });
      await saveButton.click();

      const payload = await waitForNativePayload(page);
      expect(payload.customization?.type, 'El payload debe ser de tipo cookie_printing').toBe('cookie_printing');
      expect(payload.customization?.picture, 'El payload debe incluir imagen final').toMatch(/^qa-cookie-preview-/);
      expect(payload.customization?.picture_preview, 'El payload debe incluir preview').toMatch(/^qa-cookie-preview-/);
      expect(payload.meta_data?.picture?.uuid, 'La metadata debe incluir picture uuid').toMatch(/^qa-cookie-preview-/);
      expect(payload.meta_data?.picture_preview?.uuid, 'La metadata debe incluir picture_preview uuid').toMatch(/^qa-cookie-preview-/);
    });

    await test.step('validar persistencia en IndexedDB', async () => {
      const storedCookieCustomization = await readCookieCustomizationFromIndexedDb(page, sku);
      expect(storedCookieCustomization?.hasSku, 'IndexedDB debe guardar personalización de cookies por SKU').toBe(true);
      expect(storedCookieCustomization.cookieCount, 'Debe persistirse al menos una galleta').toBeGreaterThan(0);
      expect(storedCookieCustomization.text, 'IndexedDB debe conservar el texto de la galleta').toBe(customText);
      expect(storedCookieCustomization.hasPreview, 'IndexedDB debe conservar preview de la galleta').toBe(true);
    });

    await test.step('reabrir webview con persistencia y confirmar rehidratación', async () => {
      await openCookieCustomizer(page, sku, 'true');
      await expect(page.locator('textarea').first(), 'El texto de la galleta debe rehidratarse').toHaveValue(customText, {
        timeout: 20000,
      });
    });
  });

  // Objetivo:
  // Validar que el webview de captura PayPal solo ejecute signin/captura cuando recibe
  // order_id, user_id y token; además confirma el payload enviado al endpoint de captura.
  test('@regression @site @webview @payments paypal capture webview should call capture endpoint with required query params', async ({ page }) => {
    test.setTimeout(60000);

    const apiCalls = [];
    await page.route('**/api/auth/customer/**', async (route) => {
      apiCalls.push({
        type: 'token-signin',
        url: route.request().url(),
        method: route.request().method(),
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await page.route('**/api/payments/paypal-complete', async (route) => {
      apiCalls.push({
        type: 'paypal-complete',
        url: route.request().url(),
        method: route.request().method(),
        body: route.request().postDataJSON(),
      });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });

    await test.step('abrir webview sin parámetros y validar que no capture pago', async () => {
      const response = await page.goto('/webview/order/paypal/capture', { waitUntil: 'domcontentloaded' });
      expect(response?.status(), 'La ruta PayPal webview no debe responder error de servidor').toBeLessThan(500);
      await page.waitForLoadState('networkidle').catch(() => {});
      expect(await hasHardError(page), 'La ruta PayPal webview no debe renderizar 404/502').toBe(false);
      expect(apiCalls.length, 'Sin parámetros requeridos no debe llamar APIs de signin/captura').toBe(0);
    });

    await test.step('abrir webview con parámetros y validar captura PayPal', async () => {
      await page.goto(
        '/webview/order/paypal/capture?order_id=123456&user_id=789&token=PAYPAL-TOKEN-QA&session_token=SESSION-QA',
        { waitUntil: 'domcontentloaded' }
      );

      await expect
        .poll(() => apiCalls.filter(call => call.type === 'paypal-complete').length, {
          timeout: 15000,
          message: 'El webview debe llamar paypal-complete cuando recibe parámetros completos',
        })
        .toBe(1);

      const tokenSigninCall = apiCalls.find(call => call.type === 'token-signin');
      const paypalCompleteCall = apiCalls.find(call => call.type === 'paypal-complete');

      expect(tokenSigninCall?.method, 'El signin por token debe ser GET').toBe('GET');
      expect(tokenSigninCall?.url, 'El signin debe incluir session_token encodeado').toContain('SESSION-QA');
      expect(paypalCompleteCall?.method, 'La captura PayPal debe ser POST').toBe('POST');
      expect(paypalCompleteCall?.body, 'La captura debe mandar order_id, user_id y paypal_token_id').toMatchObject({
        order_id: '123456',
        user_id: '789',
        paypal_token_id: 'PAYPAL-TOKEN-QA',
      });
    });
  });
});
