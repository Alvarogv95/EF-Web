const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el flujo de checkout en smoke para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

test('@smoke @checkout should render checkout UI correctly', async ({ page, browserName }) => {
    // El flujo incluye login, limpieza de carrito, alta de producto y navegacion a checkout.
    // En suite completa el sitio puede tardar mas por carga, por eso damos margen extra.
    test.setTimeout(120000);
    test.skip(browserName !== 'chromium', 'Checkout smoke is currently stabilized on chromium only.');
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    test.skip(
        !email || !password,
        'Skipping: EF_USER and EF_PASS are required for the checkout smoke test.'
    );

    const loginPage = new LoginPage(page);
    const secondaryCart = new SecondaryCart(page);
    const mainCart = new MainCart(page);
    const checkout = new Checkout(page);

    await test.step('Login with valid credentials', async () => {
        await loginPage.login(email, password);
        const userMenuBtn = page.getByTestId('user-menu-activator');
        await expect(userMenuBtn, 'User menu should be visible after login').toBeVisible({ timeout: 15000 });
        await expect(userMenuBtn, 'Authenticated state should show "hola" greeting in user menu').toContainText(/hola/i, { timeout: 15000 });
        console.log('Authenticated session confirmed.\n');
    });

    await test.step('Clear any leftover cart items from previous runs', async () => {
        await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        await mainCart.clearCartIfPresent(10, { strict: true });
        console.log('Cart cleared.\n');
    });

    await test.step('Add a product to cart from catalog', async () => {
        await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
        await addFirstProductToCart(page);
        console.log('Product added to cart.\n');
    });

    await test.step('Validate secondary cart and navigate to main cart', async () => {
        await secondaryCart.waitForSecondaryCart();
        await secondaryCart.validateBasicProductInfo();
        await secondaryCart.validateGoToCartButton();
        await secondaryCart.goToCart();
        console.log('Secondary cart UI is valid. Navigated to main cart.\n');
    });

    await test.step('Validate main cart and proceed to checkout', async () => {
        await mainCart.validateBasicCartInfo();
        await mainCart.validateSendToInfo();
        await mainCart.validateOrderSummaryInfo();
        await mainCart.validateButtonProceedToCheckout();
        await mainCart.goToCheckout();
        console.log('Checkout navigation successful.\n');
    });

    await test.step('Validate checkout UI renders correctly', async () => {
        await checkout.validateStepsVisible();
        await checkout.validateOrdersSummaryInfo();
        await checkout.validateYourProductsInfo();
        await checkout.validateVisibilityOfPhoneInput();
        console.log('Checkout UI is rendered correctly (steps, order summary, your products, phone input).\n');
    });
});
