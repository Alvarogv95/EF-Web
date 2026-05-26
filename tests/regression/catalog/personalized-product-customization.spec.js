const path = require('path');
const { test, expect } = require('@playwright/test');
const { DetailsProducto } = require('../../../pages/detailsProduct');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { SelectDate } = require('../../../helpers/DateToday.helper');
const { productDetailPath } = require('../../../helpers/routes.helper');

const PERSONALIZED_SKU = process.env.PERSONALIZED_PRODUCT_SKU || '26009';
const UPLOAD_FIXTURE = path.resolve(__dirname, '../../fixtures/personalized-upload-large.png');

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator.click({ timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedNormally) return true;

  const clickedForced = await locator.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedForced) return true;

  await locator.focus().catch(() => {});
  await locator.press('Enter').catch(() => {});
  return true;
}

async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

async function continuePastImageQualityWarningIfPresent(page) {
  const continueButton = page.getByRole('button', { name: /seguir personalizando/i }).first();
  if (await continueButton.isVisible({ timeout: 15000 }).catch(() => false)) {
    await clickSafe(continueButton);
  }
}

async function saveImageCustomization(page) {
  const saveButton = page.getByRole('button', { name: /guardar personalizaci[oó]n/i }).first();
  await expect(saveButton, 'El editor debe permitir guardar la personalizacion').toBeVisible({ timeout: 20000 });
  await expect(saveButton, 'Guardar personalizacion debe estar habilitado').toBeEnabled({ timeout: 20000 });
  await clickSafe(saveButton);
}

async function addPersonalizedProductToCart(page, detailsProduct) {
  const dateSelected = await SelectDate(page, { maxAttempts: 2 }).catch(() => false);
  if (!dateSelected) {
    console.log('⚠️ No se confirmo fecha antes de agregar personalizado; se resolvera si el PDP abre el dialogo.');
  }

  await detailsProduct.clickAddToCart();

  const dateDialog = detailsProduct.getDeliveryDateDialog();
  if (await dateDialog.isVisible({ timeout: 3000 }).catch(() => false)) {
    const resolvedFromDialog = await SelectDate(page, { maxAttempts: 2 }).catch(() => false);
    expect(resolvedFromDialog, 'El dialogo de fecha debe resolverse antes de agregar al carrito').toBeTruthy();
    await detailsProduct.clickAddToCart();
  }
}

// Objetivo:
// Validar el flujo de producto personalizado desde PDP:
// 1) Abrir un producto personalizable estable.
// 2) Subir imagen, continuar al editor y guardar personalizacion.
// 3) Agregar el producto personalizado al carrito y confirmar que aparece en carrito principal.
test('@regression @catalog @pdp personalized product should save image customization and add to cart', async ({ page }) => {
  test.setTimeout(120000);

  const detailsProduct = new DetailsProducto(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);

  await test.step('abrir PDP de producto personalizado', async () => {
    // Usamos SKU estable de QA; puede sobreescribirse con PERSONALIZED_PRODUCT_SKU si cambia el fixture.
    const response = await page.goto(productDetailPath(PERSONALIZED_SKU), { waitUntil: 'domcontentloaded' });
    expect(response?.status(), 'El PDP personalizado no debe responder error de servidor').toBeLessThan(500);
    expect(await hasHardError(page), 'El PDP personalizado no debe renderizar 404/502').toBe(false);

    await detailsProduct.waitForLoaded({ allowShippingGate: true });
    await expect(detailsProduct.productTitle, 'El titulo del producto personalizado debe ser visible').toContainText(/personaliza/i, {
      timeout: 15000,
    });
  });

  await test.step('subir imagen y guardar personalizacion', async () => {
    // La personalizacion usa input file oculto; setInputFiles simula elegir una imagen real desde el sistema.
    const fileInput = page.locator('input[type="file"]').first();
    await expect(fileInput, 'El PDP personalizado debe exponer input de carga de imagen').toHaveCount(1, {
      timeout: 10000,
    });

    await fileInput.setInputFiles(UPLOAD_FIXTURE);
    await continuePastImageQualityWarningIfPresent(page);

    await expect(page.getByText(/Ajusta la foto/i).first(), 'Debe abrirse el editor de ajuste de imagen').toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByRole('button', { name: /rotar/i }).first(), 'El editor debe exponer herramientas de ajuste').toBeVisible({
      timeout: 10000,
    });

    await saveImageCustomization(page);

    await expect(page.getByRole('button', { name: /editar/i }).first(), 'La personalizacion guardada debe poder editarse').toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByRole('button', { name: /eliminar/i }).first(), 'La personalizacion guardada debe poder eliminarse').toBeVisible({
      timeout: 10000,
    });
  });

  await test.step('agregar producto personalizado al carrito', async () => {
    // Despues de guardar personalizacion, el producto debe permitir agregarse y abrir el secondary cart.
    await addPersonalizedProductToCart(page, detailsProduct);
    await secondaryCart.waitForSecondaryCart();

    const secondaryCartName = await secondaryCart.getProductName();
    expect(secondaryCartName, 'El producto personalizado debe aparecer en secondary cart').toMatch(/personaliza/i);
  });

  await test.step('validar producto personalizado en carrito principal y limpiar', async () => {
    // Confirmamos que el carrito principal conserva el producto personalizado antes de limpiar el estado.
    await secondaryCart.goToCart();
    await expect(page, 'Debe navegar al carrito principal').toHaveURL(/shoppingcart/);
    await mainCart.validateBasicCartInfo();

    const cartProductName = await mainCart.getCartProductName();
    expect(cartProductName, 'El producto personalizado debe aparecer en carrito principal').toMatch(/personaliza/i);

    await mainCart.clearCartIfPresent(10, { strict: true });
  });
});
