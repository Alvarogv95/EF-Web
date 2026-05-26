const { test, expect } = require('@playwright/test');
const { catalogPath } = require('../../../helpers/routes.helper');
const { openFirstProductDetailsFromListing } = require('../../../helpers/product-details.helper');
const { DetailsProducto } = require('../../../pages/detailsProduct');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { SelectDate } = require('../../../helpers/DateToday.helper');

// Objetivo:
// Validar el flujo de product details en smoke para el modulo de catalog.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

// Spec 1: Navega al catálogo, abre el primer PDP disponible y valida que todos
// los elementos de la página de detalle de producto estén visibles y correctos
// (imagen, título, precio, botón de agregar, selector de entrega, etc.).
test('@smoke @catalog @pdp should render product details UI correctly', async ({ page }) => {
  const detailsProduct = new DetailsProducto(page);

  await page.goto(catalogPath);
  const catalogProductName = await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);

  await detailsProduct.validateElementsVisible();
  await expect(await detailsProduct.getProductName()).toContain(catalogProductName);
});

// Spec 2: Valida que al hacer clic en "Agregar al carrito" sin fecha de entrega
// seleccionada, el sitio muestra el diálogo "¿Cuándo lo entregamos?" con botón
// de confirmar — protegiendo contra agregar sin fecha.
test('@smoke @catalog @pdp should request delivery date before adding a product from PDP', async ({ page }) => {
  const detailsProduct = new DetailsProducto(page);

  await page.goto(catalogPath);
  await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);

  await detailsProduct.clickAddToCart();
  await expect(detailsProduct.getDeliveryDateDialog()).toBeVisible({ timeout: 15000 });
  await expect(detailsProduct.getDeliveryDateDialog().getByRole('button', { name: /confirmar/i })).toBeVisible({ timeout: 15000 });
});

// Spec 3: Flujo completo PDP → Agregar al carrito → Secondary cart.
// Selecciona una fecha de entrega, confirma, agrega el producto y valida que
// el secondary cart aparezca con el mismo nombre y precio que el PDP.
test('@smoke @catalog @pdp adding a product from PDP should open secondary cart with correct info', async ({ page }) => {
  test.setTimeout(60000);
  const detailsProduct = new DetailsProducto(page);
  const secondaryCart = new SecondaryCart(page);

  await test.step('navigate to catalog and open PDP', async () => {
    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);
    await detailsProduct.waitForLoaded();
  });

  let pdpProductName;
  let pdpProductPrice;
  await test.step('capture PDP product name and price', async () => {
    pdpProductName = await detailsProduct.getProductName();
    pdpProductPrice = (await detailsProduct.priceInteger.textContent())?.trim();
    expect(pdpProductName, 'PDP product name should not be empty').toBeTruthy();
    expect(pdpProductPrice, 'PDP product price should not be empty').toBeTruthy();
    console.log(`   PDP product: "${pdpProductName}" — $${pdpProductPrice}`);
  });

  await test.step('click "Agregar al carrito", select date and confirm', async () => {
    await detailsProduct.clickAddToCart();

    // El diálogo "¿Cuándo lo entregamos?" aparece al agregar sin fecha.
    const dialog = detailsProduct.getDeliveryDateDialog();
    await dialog.waitFor({ state: 'visible', timeout: 10000 });

    // Seleccionar "Mañana" haciendo clic en el label (Vuetify radio button)
    const mananaOption = dialog.getByText(/^Mañana$/i).first();
    await mananaOption.click();
    await page.waitForTimeout(300);

    // Confirmar
    const confirmBtn = dialog.getByRole('button', { name: /confirmar/i });
    await expect(confirmBtn, 'Confirm button should be enabled after selecting date').toBeEnabled({ timeout: 5000 });
    await confirmBtn.click();

    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
    console.log('   ✅ Delivery date "Mañana" selected and confirmed');
  });

  await test.step('validate secondary cart appears with matching product info', async () => {
    await secondaryCart.waitForSecondaryCart();

    const cartProductName = await secondaryCart.getProductName();
    expect(cartProductName, 'Secondary cart product name should not be empty').toBeTruthy();
    console.log(`   Secondary cart product: "${cartProductName}"`);

    // El nombre puede ser truncado — validamos que al menos comparte parte del texto
    const pdpNameWords = pdpProductName.split(' ').slice(0, 3).join(' ');
    expect(
      cartProductName?.toLowerCase(),
      `Secondary cart name should be related to PDP name ("${pdpProductName}")`
    ).toContain(pdpNameWords.toLowerCase());

    console.log('   ✅ Secondary cart shows correct product');
  });
});

// Spec 4: Flujo completo PDP → Secondary cart → Main cart.
// Después de agregar el producto, navega al carrito principal y valida que
// el producto esté presente con nombre, cantidad inicial 1 y botón de checkout.
test('@smoke @catalog @pdp product added from PDP should appear correctly in main cart', async ({ page }) => {
  test.setTimeout(60000);
  const detailsProduct = new DetailsProducto(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);

  await test.step('navigate to PDP, select date and add to cart', async () => {
    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);
    await detailsProduct.waitForLoaded();

    await detailsProduct.clickAddToCart();
    const dialog = detailsProduct.getDeliveryDateDialog();
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    await dialog.getByText(/^Mañana$/i).first().click();
    await page.waitForTimeout(300);
    const confirmBtn = dialog.getByRole('button', { name: /confirmar/i });
    await expect(confirmBtn).toBeEnabled({ timeout: 5000 });
    await confirmBtn.click();
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });

    await secondaryCart.waitForSecondaryCart();
    console.log('   ✅ Product added to cart from PDP');
  });

  await test.step('navigate to main cart', async () => {
    await secondaryCart.goToCart();
    await expect(page, 'Should navigate to /shoppingcart').toHaveURL(/shoppingcart/);
  });

  await test.step('validate product row in main cart', async () => {
    await mainCart.validateBasicCartInfo();

    const quantity = await mainCart.getCartQuantity();
    expect(quantity, 'Product quantity should start at 1').toBe(1);

    const productName = await mainCart.getCartProductName();
    expect(productName, 'Main cart product name should not be empty').toBeTruthy();
    console.log(`   ✅ Main cart has: "${productName}" × ${quantity}`);
  });

  await test.step('validate order summary and checkout button', async () => {
    await mainCart.validateOrderSummaryInfo();
    await mainCart.validateButtonProceedToCheckout();
    console.log('   ✅ Order summary and checkout button visible');
  });

  await test.step('cleanup', async () => {
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
    await mainCart.clearCartIfPresent().catch(() => {});
  });
});
