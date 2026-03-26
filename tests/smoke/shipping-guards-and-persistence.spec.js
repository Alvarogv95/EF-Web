const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../pages/home.page');
const { DetailsProducto } = require('../../pages/detailsProduct');
const { openFirstProductDetailsFromListing } = require('../../helpers/product-details.helper');

const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

// Objetivo:
// Asegurar que el CTA "Ver regalos" no permita continuar sin selector de envio completo.
// Validaciones clave:
// 1) Si el boton esta deshabilitado, debe seguir bloqueado sin estado/ciudad/fecha.
// 2) Si aparece habilitado por comportamiento del entorno, no debe navegar al listing sin seleccion valida.
test('@smoke should guard "Ver regalos" until shipping selector is completed', async ({ page }) => {
  const home = new HomePage(page);

  await home.goto();

  const viewGiftsButton = await home.getViewGiftsButton();
  const startingPath = new URL(page.url()).pathname;
  const buttonEnabled = await viewGiftsButton.isEnabled().catch(() => false);

  if (!buttonEnabled) {
    await expect(viewGiftsButton, 'The "Ver regalos" button should stay disabled until shipping data is selected').toBeDisabled();
    return;
  }

  await viewGiftsButton.click();
  await page.waitForTimeout(1200);

  const resultingPath = new URL(page.url()).pathname;
  expect(
    resultingPath,
    'The storefront navigated to listing without requiring shipping selector completion'
  ).toBe(startingPath);
});

// Objetivo:
// Validar continuidad del flujo de envio desde Home hasta Listing/PDP.
// Validaciones clave:
// 1) Estado, ciudad y fecha quedan seleccionados en Home.
// 2) Navega al listing correcto con la seleccion aplicada.
// 3) En PDP se muestra una forma valida de continuar: Add to Cart o gate de envio.
// 4) El producto abierto en PDP coincide con el elegido en listing.
test('@smoke should keep shipping flow available from home to listing and PDP', async ({ page }) => {
  const home = new HomePage(page);
  const detailsProduct = new DetailsProducto(page);

  await home.goto();
  await home.selectLocation('Nuevo León', 'Monterrey');
  await home.selectDeliveryDate();

  const selectedHomeDate = await home.getSelectedDeliveryDateText();
  expect(selectedHomeDate, 'Home shipping selector should keep a selected delivery date').toBeTruthy();
  expect(selectedHomeDate).not.toMatch(DELIVERY_DATE_PLACEHOLDER);

  await home.clickViewGifts();
  await expect(page, 'The home shipping selector should route to a listing page').toHaveURL(/florerias|nuevo-leon|monterrey/i);

  const listingPath = page.url();
  const listingProductName = await openFirstProductDetailsFromListing(page, detailsProduct, listingPath);

  const shippingGateButton = page.getByRole('button', { name: /¿A d[oó]nde quieres enviar\?/i }).first();
  const addToCartVisible = await detailsProduct.addToCartButton.isVisible().catch(() => false);
  const gateVisible = await shippingGateButton.isVisible().catch(() => false);

  expect(
    addToCartVisible || gateVisible,
    'PDP should expose either Add to Cart or the shipping gate to continue the commercial flow'
  ).toBeTruthy();

  const pdpProductName = await detailsProduct.getProductName();
  expect(pdpProductName, 'The PDP should match the product opened from listing').toContain(listingProductName);
});
