const { test, expect } = require('@playwright/test');
const { catalogPath } = require('../../helpers/routes.helper');
const { openFirstProductDetailsFromListing } = require('../../helpers/product-details.helper');
const { DetailsProducto } = require('../../pages/detailsProduct');

test('@smoke should render product details UI correctly', async ({ page }) => {
  const detailsProduct = new DetailsProducto(page);

  await page.goto(catalogPath);
  const catalogProductName = await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);

  await detailsProduct.validateElementsVisible();
  await expect(await detailsProduct.getProductName()).toContain(catalogProductName);
});

test('@smoke should request delivery date before adding a product from PDP', async ({ page }) => {
  const detailsProduct = new DetailsProducto(page);

  await page.goto(catalogPath);
  await openFirstProductDetailsFromListing(page, detailsProduct, catalogPath);

  await detailsProduct.clickAddToCart();
  await expect(detailsProduct.getDeliveryDateDialog()).toBeVisible({ timeout: 15000 });
  await expect(detailsProduct.getDeliveryDateDialog().getByRole('button', { name: /confirmar/i })).toBeVisible({ timeout: 15000 });
});
