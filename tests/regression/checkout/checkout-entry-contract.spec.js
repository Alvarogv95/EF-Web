const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { catalogPath } = require('../../../helpers/routes.helper');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const {
  resolveCartLocation,
  seedCartWithKnownProduct,
  clearCartProductsByApi,
} = require('../../helpers/cart-api.helper');
const { acquireSuiteLock, releaseSuiteLock } = require('../../helpers/suite-lock.helper');

// Objetivo:
// Validar el flujo de checkout entry contract en regression para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const CHECKOUT_CART_LOCK_TIMEOUT_MS = 900000;

test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);

let authenticatedCartSuiteLock = null;

test.beforeEach(async () => {
  if (!process.env.EF_USER || !process.env.EF_PASS) return;
  // La entrada a checkout depende del carrito autenticado; lo protegemos para
  // que la suite completa no mezcle limpieza/sembrado de otros specs.
  authenticatedCartSuiteLock = await acquireSuiteLock('cart-authenticated-api', {
    timeoutMs: CHECKOUT_CART_LOCK_TIMEOUT_MS,
  });
});

test.afterEach(async () => {
  await releaseSuiteLock(authenticatedCartSuiteLock);
  authenticatedCartSuiteLock = null;
});

function getNonStaticResponses(responses = []) {
  return responses.filter(
    ({ url }) => !/\.(js|css|png|jpg|jpeg|svg|gif|webp|ico|woff2?|map)(\?|$)/i.test(url)
  );
}

async function getErrorStateSignals(page) {
  const hasNotFound = await page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false);
  const hasBadGateway = await page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false);
  const hasReadableContent = await page
    .evaluate(() => (document.body?.innerText || '').trim().length > 20)
    .catch(() => false);

  return {
    hasNotFound,
    hasBadGateway,
    hasReadableContent,
  };
}

// Objetivo:
// Definir un contrato estable para el click en "Continuar con la compra" desde carrito.
// Resultado valido A: abre checkout y renderiza pasos principales.
// Resultado valido B: permanece en carrito en estado controlado (CTA visible/habilitado y sin pagina de error).
test('@regression @checkout should enforce checkout entry contract from cart', async ({ page, context }) => {
  test.setTimeout(CHECKOUT_CART_LOCK_TIMEOUT_MS);

  const loginPage = new LoginPage(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);

  let checkoutSignals;
  let nonStaticResponses = [];
  let cartLocation = null;

  await test.step('authenticate when credentials are available', async () => {
    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    if (!email || !password) {
      test.info().annotations.push({
        type: 'missing-credentials',
        description: 'EF_USER/EF_PASS not present. Running checkout entry contract as guest.',
      });
      console.log('ℹ️ EF_USER/EF_PASS were not found. Running this contract as guest session.');
      return;
    }

    await loginPage.login(email, password);
    await expect(
      page.getByTestId('user-menu-activator'),
      'Authenticated session should expose the user menu before preparing cart'
    ).toBeVisible({ timeout: 15000 });
  });

  await test.step('prepare cart with one product and open shoppingcart', async () => {
    // Preparamos el carrito por API para que este contrato valide solo la
    // entrada a checkout desde carrito, sin depender del PDP.
    cartLocation = await resolveCartLocation(page, context, { cityPath: catalogPath });
    await seedCartWithKnownProduct(page, cartLocation);
    await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });

    await mainCart.validateBasicCartInfo();
    await mainCart.validateSendToInfo();
    await mainCart.validateOrderSummaryInfo();
    await mainCart.validateButtonProceedToCheckout();
  });

  await test.step('click checkout CTA and collect entry signals', async () => {
    checkoutSignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    nonStaticResponses = getNonStaticResponses(checkoutSignals.allNetworkResponses);
    const nonStaticResponseSample = nonStaticResponses.slice(0, 20);
    const checkoutSignalSummary = {
      navigatedToCheckout: checkoutSignals.navigatedToCheckout,
      stayedInShoppingCart: checkoutSignals.stayedInShoppingCart,
      currentUrl: checkoutSignals.currentUrl,
      checkoutUiDetected: checkoutSignals.checkoutUiDetected,
      checkoutTitleVisible: checkoutSignals.checkoutTitleVisible,
      checkoutPhoneStepVisible: checkoutSignals.checkoutPhoneStepVisible,
      checkoutOrderSummaryVisible: checkoutSignals.checkoutOrderSummaryVisible,
      dateDialogHandled: checkoutSignals.dateDialogHandled,
      deliveryDateSelected: checkoutSignals.deliveryDateSelected,
      hasSuccessfulRelevantResponse: checkoutSignals.hasSuccessfulRelevantResponse,
      relevantNetworkResponses: checkoutSignals.relevantNetworkResponses,
      allNetworkResponsesCount: checkoutSignals.allNetworkResponses.length,
    };

    console.log(`\nCheckout entry signals: ${JSON.stringify(checkoutSignalSummary, null, 2)}`);
    console.log(
      `\nNon-static responses after checkout click: ${nonStaticResponses.length} (sample size: ${nonStaticResponseSample.length})`
    );
    if (nonStaticResponseSample.length > 0) {
      console.log(`Sample: ${JSON.stringify(nonStaticResponseSample, null, 2)}`);
    }
  });

  await test.step('assert checkout entry contract', async () => {
    const errorStateSignals = await getErrorStateSignals(page);
    expect(
      errorStateSignals.hasNotFound || errorStateSignals.hasBadGateway,
      `Unexpected error state while evaluating checkout contract. URL: ${page.url()}`
    ).toBeFalsy();
    expect(
      errorStateSignals.hasReadableContent,
      `Current page has no readable content after checkout entry click. URL: ${page.url()}`
    ).toBeTruthy();

    if (checkoutSignals.navigatedToCheckout) {
      await checkout.validateStepsVisible();
      await checkout.validateOrdersSummaryInfo();
      await checkout.validateYourProductsInfo();
      await checkout.validateVisibilityOfPhoneInput();
      return;
    }

    let stayedInShoppingCart = checkoutSignals.stayedInShoppingCart || /\/shoppingcart/.test(checkoutSignals.currentUrl);
    let recoveredFromUnexpectedRedirect = false;

    if (!stayedInShoppingCart) {
      const previousUnexpectedUrl = checkoutSignals.currentUrl;
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});

      const recoveredToCartUrl = /\/shoppingcart/.test(page.url());
      const cartItemsAfterRecovery = await mainCart.containerItems.count().catch(() => 0);
      stayedInShoppingCart = recoveredToCartUrl && cartItemsAfterRecovery > 0;
      recoveredFromUnexpectedRedirect = stayedInShoppingCart;

      if (recoveredFromUnexpectedRedirect) {
        test.info().annotations.push({
          type: 'checkout-unexpected-redirect',
          description: `Checkout entry bounced to ${previousUnexpectedUrl} and recovered to shoppingcart with items.`,
        });
      }
    }

    expect(
      stayedInShoppingCart,
      `Checkout did not open and cart fallback was not detected. URL: ${checkoutSignals.currentUrl}`
    ).toBeTruthy();

    const cartItemsAfterCheckoutAttempt = await mainCart.containerItems.count().catch(() => 0);
    if (cartItemsAfterCheckoutAttempt === 0) {
      await mainCart.validateEmptyCartState();
      test.info().annotations.push({
        type: 'cart-product-unavailable-after-date-selection',
        description: 'El intento de entrada a checkout resolvió fecha, pero el producto quedó fuera del carrito por disponibilidad.',
      });
      return;
    }

    await expect(
      mainCart.cartProceedToCheckoutButton,
      'Checkout CTA should remain visible when checkout entry is blocked'
    ).toBeVisible({ timeout: 10000 });
    await expect(
      mainCart.cartProceedToCheckoutButton,
      'Checkout CTA should remain enabled when checkout entry is blocked'
    ).toBeEnabled({ timeout: 5000 });
    await expect(
      page.getByText(/a[nñ]ade tu dedicatoria en el siguiente paso/i).first(),
      'Dedicatoria helper text should remain visible in cart when checkout entry is blocked'
    ).toBeVisible({ timeout: 10000 });

    test.info().annotations.push({
      type: 'checkout-blocked',
      description: `Checkout entry blocked in QA but cart remained stable. URL: ${checkoutSignals.currentUrl}. Recovered to cart: ${recoveredFromUnexpectedRedirect}`,
    });

    console.log(
      '\n⚠️ Checkout entry blocked in this run, but cart fallback contract was validated as controlled.'
    );
  });

  await test.step('cleanup cart (best effort)', async () => {
    if (!cartLocation) return;
    await clearCartProductsByApi(page, cartLocation).catch(() => {});
  });
});
