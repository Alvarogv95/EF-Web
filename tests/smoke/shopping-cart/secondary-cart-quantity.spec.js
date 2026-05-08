const { test, expect } = require('@playwright/test');
const { MainCart } = require('../../../pages/main.cart');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
} = require('../../helpers/cart-api.helper');

test.describe('Secondary Cart Quantity Controls', () => {
  test.beforeEach(({ }, testInfo) => {
    testInfo.skip(testInfo.project.name !== 'chromium', 'Secondary cart quantity controls are currently stabilized on chromium only.');
  });

  test.afterEach(async ({ page }) => {
    const mainCart = new MainCart(page);
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await mainCart.clearCartIfPresent().catch(() => {});
  });

  // Objetivo:
  // Validar que el control de cantidad dentro del modal "Agregaste al carrito"
  // permite agregar una unidad con "+" y quitar esa unidad con "-".
  // Este spec cubre el flujo visible de la captura: producto agregado, cantidad,
  // total del resumen y CTA "Ir al carrito" dentro del secondary cart.
  test('@smoke secondary cart quantity buttons should add and remove one unit', async ({ page, context }) => {
    test.setTimeout(90000);
    const mainCart = new MainCart(page);
    const secondaryCart = new SecondaryCart(page);

    await test.step('preparar carrito limpio con un producto conocido', async () => {
      // Limpiamos el carrito y sembramos un producto estable por API para probar solo el modal.
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await mainCart.clearCartIfPresent().catch(() => {});

      const cartLocation = await resolveCartLocation(page, context);
      await seedCartWithKnownProduct(page, cartLocation);
    });

    await test.step('abrir secondary cart desde el icono del carrito', async () => {
      // Abrimos el modal lateral desde el header para interactuar con los botones "+" y "-".
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(secondaryCart.openCartButton, 'Cart icon should be visible before opening secondary cart').toBeVisible({
        timeout: 10000,
      });
      await secondaryCart.openCartButton.click({ timeout: 5000 }).catch(async () => {
        await secondaryCart.openCartButton.click({ force: true, timeout: 5000 });
      });
      await secondaryCart.waitForSecondaryCart();
      await secondaryCart.validateBasicProductInfo();
      await secondaryCart.validateGoToCartButton();
    });

    let totalAtQuantityOne;

    await test.step('validar cantidad inicial en 1', async () => {
      // El primer agregado debe iniciar en una sola unidad y mostrar un total positivo.
      const initialQuantity = await secondaryCart.getProductQuantity();
      totalAtQuantityOne = await secondaryCart.getOrderSummaryTotal();

      expect(initialQuantity, 'Secondary cart quantity should start at 1 after first add').toBe(1);
      expect(totalAtQuantityOne, 'Secondary cart total should be greater than zero at quantity 1').toBeGreaterThan(0);
    });

    let totalAtQuantityTwo;

    await test.step('dar click en "+" y validar que agrega una unidad', async () => {
      // Al presionar "+", el input debe pasar de 1 a 2 y el total debe aumentar.
      await secondaryCart.increaseQuantity();

      const quantityAfterIncrease = await secondaryCart.getProductQuantity();
      totalAtQuantityTwo = await secondaryCart.getOrderSummaryTotal();

      expect(quantityAfterIncrease, 'Secondary cart quantity should be 2 after clicking "+"').toBe(2);
      expect(totalAtQuantityTwo, 'Secondary cart total should increase after clicking "+"').toBeGreaterThan(totalAtQuantityOne);
      await expect(secondaryCart.productGoToCartButton, 'Go to cart CTA should reflect quantity 2').toContainText(/\(2\)/, {
        timeout: 10000,
      });
    });

    await test.step('dar click en "-" y validar que quita la unidad agregada', async () => {
      // Al presionar "-", el input debe regresar de 2 a 1 y el total debe disminuir.
      await secondaryCart.decreaseQuantity();

      const quantityAfterDecrease = await secondaryCart.getProductQuantity();
      const totalAfterDecrease = await secondaryCart.getOrderSummaryTotal();

      expect(quantityAfterDecrease, 'Secondary cart quantity should return to 1 after clicking "-"').toBe(1);
      expect(totalAfterDecrease, 'Secondary cart total should decrease after clicking "-"').toBeLessThan(totalAtQuantityTwo);
      await expect(secondaryCart.productGoToCartButton, 'Go to cart CTA should reflect quantity 1').toContainText(/\(1\)/, {
        timeout: 10000,
      });
    });
  });
});
