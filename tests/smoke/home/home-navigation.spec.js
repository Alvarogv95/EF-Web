const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');

// Objetivo:
// Validar el flujo de home navigation en smoke para el modulo de home.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const criticalHomeCategories = [
  { name: 'Cumpleaños', href: '/todo-cumpleanos?mc=14', expectedPath: /\/todo-cumpleanos/ },
  { name: 'Flores y plantas', href: '/todas-las-flores?mc=5', expectedPath: /\/todas-las-flores/ },
  { name: 'Regalos', href: '/todos-los-regalos?mc=6', expectedPath: /\/todos-los-regalos/ },
];

for (const category of criticalHomeCategories) {
  test(`@smoke @home Home routes "${category.name}" to its listing page`, async ({ page }) => {
    test.setTimeout(60000);
    const home = new HomePage(page);
    const listingProductName = page.locator('.text-black-primary.text-truncate.text-ellipsis.body-1-regular').first();

    await home.goto();
    await home.goToCategory(category.name, category.href);

    await expect(page, `The category "${category.name}" did not open the expected listing page`).toHaveURL(category.expectedPath);

    const listingVisible = await listingProductName.isVisible({ timeout: 6000 }).catch(() => false);
    if (!listingVisible) {
      await home.completeDeliverySelectionIfPresent('Nuevo León', 'Monterrey', 4000).catch(() => false);
      await page.waitForLoadState('networkidle').catch(() => {});
    }

    await expect(listingProductName, `The listing page for "${category.name}" did not render any products`).toBeVisible({ timeout: 15000 });
  });
}
