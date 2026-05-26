const path = require('path');
const { test, expect } = require('@playwright/test');

const DEFAULT_TEXT_WEBVIEW_PRODUCT_SKU = '9092-P';
const DEFAULT_IMAGE_WEBVIEW_PRODUCT_SKU = '19066';
const UPLOAD_FIXTURE = path.resolve(__dirname, '../../fixtures/personalized-upload-large.png');

function resolveTextWebviewSku() {
  return process.env.WEBVIEW_TEXT_PRODUCT_SKU || DEFAULT_TEXT_WEBVIEW_PRODUCT_SKU;
}

function resolveImageWebviewSku() {
  return process.env.WEBVIEW_IMAGE_PRODUCT_SKU || process.env.WEBVIEW_PRODUCT_SKU || DEFAULT_IMAGE_WEBVIEW_PRODUCT_SKU;
}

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

async function mockCustomizationPreviewUpload(page) {
  let uploadCounter = 0;

  await page.route('**/api/product/customization-preview', async (route) => {
    uploadCounter += 1;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        uuid: `qa-customizer-preview-${uploadCounter}`,
        src: `https://qa.enviaflores.test/customizer-preview-${uploadCounter}.png`,
      }),
    });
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

async function readCustomizationFromIndexedDb(page, customizationIndex, sku) {
  return page.evaluate(
    ({ customizationIndex: index, sku: productSku }) => new Promise((resolve) => {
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
        const getRequest = objectStore.get(index);

        getRequest.onerror = () => resolve(null);
        getRequest.onsuccess = () => {
          const storedValue = getRequest.result?.[productSku];
          if (!storedValue) return resolve(null);

          resolve({
            hasSku: true,
            lastTimeUpdated: storedValue.lastTimeUpdated,
            data: {
              text: storedValue.data?.text,
              fontName: storedValue.data?.font?.name,
              hasOriginalFile: Boolean(storedValue.data?.originalFile),
              lowQualityImageAccepted: storedValue.data?.lowQualityImageAccepted,
              coordinates: storedValue.data?.coordinates
                ? {
                    width: storedValue.data.coordinates.width,
                    height: storedValue.data.coordinates.height,
                    orientation: storedValue.data.coordinates.orientation,
                  }
                : null,
            },
          });
        };
      };
    }),
    { customizationIndex, sku }
  );
}

async function waitForNativePayload(page) {
  await page.waitForFunction(() => window.__efNativeMessages?.length > 0, null, { timeout: 30000 });

  return page.evaluate(() => {
    const rawMessage = window.__efNativeMessages.at(-1);
    return typeof rawMessage === 'string' ? JSON.parse(rawMessage) : rawMessage;
  });
}

async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

async function acceptImageQualityWarningIfPresent(page) {
  const keepImageButton = page
    .getByRole('button', { name: /conservar|mantener|seguir|usar|keep/i })
    .last();

  if (await keepImageButton.isVisible({ timeout: 5000 }).catch(() => false)) {
    await keepImageButton.click();
  }
}

async function openTextCustomizer(page, sku, persistentCustomization) {
  const response = await page.goto(
    `/webview/text-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=${persistentCustomization}&platform=ios`,
    { waitUntil: 'domcontentloaded' }
  );

  expect(response?.status(), 'El webview de texto no debe responder error de servidor').toBeLessThan(500);
  await page.waitForLoadState('networkidle').catch(() => {});
  expect(await hasHardError(page), 'El webview de texto no debe renderizar 404/502').toBe(false);
}

async function openImageCustomizer(page, sku, persistentCustomization) {
  const response = await page.goto(
    `/webview/image-customizer?product_sku=${encodeURIComponent(sku)}&persistent_customization=${persistentCustomization}&platform=ios`,
    { waitUntil: 'domcontentloaded' }
  );

  expect(response?.status(), 'El webview de imagen no debe responder error de servidor').toBeLessThan(500);
  await page.waitForLoadState('networkidle').catch(() => {});
  expect(await hasHardError(page), 'El webview de imagen no debe renderizar 404/502').toBe(false);
}

test.describe('Webview customizers persistence contract', () => {
  test.beforeEach(async ({ page }) => {
    await installNativeBridgeCapture(page);
    await mockCustomizationPreviewUpload(page);
    await clearCustomizerIndexedDb(page);
  });

  // Objetivo:
  // Validar que el personalizador de texto guarde la personalización, mande payload nativo
  // y pueda restaurar la información desde IndexedDB cuando se abre con persistencia activa.
  test('@regression @site @webview @customizer text customizer should send native payload and restore saved text', async ({ page }) => {
    test.setTimeout(90000);

    const sku = resolveTextWebviewSku();
    const customText = `QA${Date.now() % 10000}`;

    await test.step('guardar texto personalizado y capturar payload nativo', async () => {
      await openTextCustomizer(page, sku, 'false');

      const textInput = page.locator('textarea').first();
      await expect(textInput, 'El webview de texto debe exponer el campo editable').toBeVisible({ timeout: 15000 });
      await textInput.fill(customText);

      const saveButton = page.getByRole('button', { name: /guardar|save/i }).first();
      await expect(saveButton, 'El webview de texto debe permitir guardar').toBeVisible({ timeout: 15000 });
      await saveButton.click();

      const payload = await waitForNativePayload(page);
      expect(payload.customization, 'El payload nativo debe incluir nodo customization').toBeTruthy();
      expect(payload.customization.text, 'El payload nativo debe incluir el texto capturado').toBe(customText);
      expect(payload.customization.picture_preview, 'El payload debe referenciar el preview generado').toMatch(/^qa-customizer-preview-/);
      expect(payload.meta_data.picture_preview.uuid, 'El payload debe incluir metadata completa del preview').toMatch(/^qa-customizer-preview-/);
    });

    await test.step('validar persistencia en IndexedDB', async () => {
      const storedTextCustomization = await readCustomizationFromIndexedDb(page, 1, sku);
      expect(storedTextCustomization?.hasSku, 'IndexedDB debe guardar la personalizacion por SKU').toBe(true);
      expect(storedTextCustomization.data.text, 'IndexedDB debe conservar el texto personalizado').toBe(customText);
      expect(storedTextCustomization.data.fontName, 'IndexedDB debe conservar la fuente seleccionada').toBeTruthy();
    });

    await test.step('reabrir webview con persistencia y confirmar rehidratacion', async () => {
      await openTextCustomizer(page, sku, 'true');

      await expect(
        page.locator('textarea').first(),
        'El webview debe rehidratar el texto guardado desde IndexedDB'
      ).toHaveValue(customText, { timeout: 15000 });
    });
  });

  // Objetivo:
  // Validar que el personalizador de imagen suba preview mockeado, mande payload nativo
  // y persista datos mínimos de recorte/imagen en IndexedDB sin agregar productos al carrito.
  test('@regression @site @webview @customizer image customizer should send native payload and persist uploaded image', async ({ page }) => {
    test.setTimeout(120000);

    const sku = resolveImageWebviewSku();

    await test.step('subir imagen y guardar personalizacion', async () => {
      await openImageCustomizer(page, sku, 'false');

      const fileInput = page.locator('input[type="file"]').first();
      await expect(fileInput, 'El webview de imagen debe exponer input de archivo').toHaveCount(1, {
        timeout: 15000,
      });

      await fileInput.setInputFiles(UPLOAD_FIXTURE);
      await acceptImageQualityWarningIfPresent(page);

      const saveButton = page.getByRole('button', { name: /guardar|save/i }).last();
      await expect(saveButton, 'El editor de imagen debe exponer accion de guardar').toBeVisible({ timeout: 30000 });
      await expect(saveButton, 'La accion de guardar imagen debe estar habilitada').toBeEnabled({ timeout: 30000 });
      await saveButton.click();

      const payload = await waitForNativePayload(page);
      expect(payload.customization, 'El payload nativo debe incluir customization de imagen').toBeTruthy();
      expect(payload.customization.picture, 'El payload debe referenciar la imagen subida').toMatch(/^qa-customizer-preview-/);
      expect(payload.customization.picture_preview, 'El payload debe referenciar el preview de imagen').toMatch(/^qa-customizer-preview-/);
      expect(payload.meta_data.picture.uuid, 'El payload debe incluir metadata de la imagen').toMatch(/^qa-customizer-preview-/);
      expect(payload.meta_data.picture_preview.uuid, 'El payload debe incluir metadata del preview').toMatch(/^qa-customizer-preview-/);
    });

    await test.step('validar persistencia de imagen en IndexedDB', async () => {
      const storedImageCustomization = await readCustomizationFromIndexedDb(page, 0, sku);
      expect(storedImageCustomization?.hasSku, 'IndexedDB debe guardar imagen por SKU').toBe(true);
      expect(storedImageCustomization.data.hasOriginalFile, 'IndexedDB debe conservar el archivo original').toBe(true);
      expect(storedImageCustomization.data.coordinates, 'IndexedDB debe conservar coordenadas de recorte').toBeTruthy();
    });

    await test.step('reabrir webview con persistencia y confirmar que no vuelve al estado vacío', async () => {
      await openImageCustomizer(page, sku, 'true');

      const uploaderVisible = await page.getByText(/agregar foto|add photo/i).first().isVisible().catch(() => false);
      const cropperVisible = await page.locator('.cropper-container').first().isVisible({ timeout: 15000 }).catch(() => false);

      expect(
        cropperVisible || !uploaderVisible,
        'El webview debe rehidratar la imagen y mostrar el editor en lugar del estado vacío'
      ).toBe(true);
    });
  });
});
