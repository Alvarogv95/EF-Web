const { getJsonWithRetry, requestWithRetry } = require('./api-resilience.helper');

const KNOWN_PRODUCT_ID = 3; // "Clásico Amor con 12 Rosas Rojas" — stable test product
const FALLBACK_CART_LOCATION = { storeId: 1, cityId: 15696 }; // Monterrey fallback

function buildCartProductItem({ productId = KNOWN_PRODUCT_ID, productPosition = 1 }) {
  return {
    id: productId,
    quantity: 1,
    sold_by: 'main',
    parent_product_id: null,
    megamenu_category_id: 0,
    megamenu_category_list_id: 0,
    megamenu_subcategory_id: 0,
    product_position: productPosition,
    category_id: 1,
    category_name: 'Más vendidos',
  };
}

function buildKnownProductPayload({ storeId, cityId, productId = KNOWN_PRODUCT_ID }) {
  return {
    product: [buildCartProductItem({ productId })],
    shipping: { date: null, schedule: '', valid_until: '' },
    storeId,
    cityId,
    fbp: '',
  };
}

async function resolveCartLocation(page, context, options = {}) {
  const {
    cityPath = '/florerias-nuevo-leon/monterrey',
    fallback = FALLBACK_CART_LOCATION,
  } = options;

  await page.goto(cityPath, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('domcontentloaded', { timeout: 6000 }).catch(() => {});

  const cookies = await context.cookies();
  const efldl = cookies.find((cookie) => cookie.name === 'efldl');

  if (!efldl) {
    return { ...fallback };
  }

  try {
    const parsed = JSON.parse(decodeURIComponent(efldl.value));
    return {
      storeId: parsed.store?.id ?? fallback.storeId,
      cityId: parsed.city?.id ?? fallback.cityId,
    };
  } catch (_) {
    return { ...fallback };
  }
}

async function clearProductFromCart(page, { storeId, cityId, productId = KNOWN_PRODUCT_ID }) {
  await requestWithRetry(page.request, 'delete', `/api/shopping-cart/product/${productId}`, {
    attempts: 2,
    retryDelayMs: 500,
    data: { location: { storeId, cityId } },
    failOnStatusCode: false,
  }).catch(() => {});
}

async function getCartProducts(page) {
  const { response, body } = await getJsonWithRetry(page.request, '/api/shopping-cart', {
    attempts: 4,
    retryDelayMs: 1000,
  });

  if (response.status() !== 200) {
    throw new Error(`Fetching cart should return 200. Received ${response.status()}.`);
  }

  return body.products?.items || [];
}

async function clearCartProductsByApi(page, { storeId, cityId }) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const products = await getCartProducts(page);
    if (products.length === 0) {
      return;
    }

    for (const product of products) {
      const productId = product.id || product.product_id || product.productId;
      if (!productId) continue;
      await clearProductFromCart(page, { storeId, cityId, productId });
    }
  }

  const pendingProducts = await getCartProducts(page);
  if (pendingProducts.length > 0) {
    throw new Error(`Cart cleanup by API left ${pendingProducts.length} product(s).`);
  }
}

async function addProductToCartByApi(page, { storeId, cityId, productId = KNOWN_PRODUCT_ID, productPosition = 1 }) {
  const addResponse = await requestWithRetry(page.request, 'post', '/api/shopping-cart/product', {
    attempts: 4,
    retryDelayMs: 1000,
    data: {
      product: [buildCartProductItem({ productId, productPosition })],
      shipping: { date: null, schedule: '', valid_until: '' },
      storeId,
      cityId,
      fbp: '',
    },
  });

  if (addResponse.status() !== 204) {
    throw new Error(`Adding product ${productId} to cart should return 204. Received ${addResponse.status()}.`);
  }
}

async function seedCartWithKnownProduct(page, { storeId, cityId, productId = KNOWN_PRODUCT_ID }) {
  await clearCartProductsByApi(page, { storeId, cityId });

  await addProductToCartByApi(page, { storeId, cityId, productId });

  const { response: cartResponse, body: cart } = await getJsonWithRetry(page.request, '/api/shopping-cart', {
    attempts: 4,
    retryDelayMs: 1000,
  });
  if (cartResponse.status() !== 200) {
    throw new Error(`Fetching cart after seed should return 200. Received ${cartResponse.status()}.`);
  }
  if ((cart.products?.count || 0) <= 0) {
    throw new Error('Seeded cart should contain at least one product.');
  }

  return cart;
}

async function seedCartWithProducts(page, { storeId, cityId, productIds = [KNOWN_PRODUCT_ID] }) {
  await clearCartProductsByApi(page, { storeId, cityId });

  for (let index = 0; index < productIds.length; index++) {
    await addProductToCartByApi(page, {
      storeId,
      cityId,
      productId: productIds[index],
      productPosition: index + 1,
    });
  }

  const { response: cartResponse, body: cart } = await getJsonWithRetry(page.request, '/api/shopping-cart', {
    attempts: 4,
    retryDelayMs: 1000,
  });
  if (cartResponse.status() !== 200) {
    throw new Error(`Fetching cart after seeding products should return 200. Received ${cartResponse.status()}.`);
  }
  if ((cart.products?.items || []).length < productIds.length) {
    throw new Error(`Seeded cart should contain ${productIds.length} product(s). Received ${cart.products?.items?.length || 0}.`);
  }

  return cart;
}

module.exports = {
  KNOWN_PRODUCT_ID,
  FALLBACK_CART_LOCATION,
  buildCartProductItem,
  buildKnownProductPayload,
  resolveCartLocation,
  clearProductFromCart,
  clearCartProductsByApi,
  addProductToCartByApi,
  seedCartWithKnownProduct,
  seedCartWithProducts,
};
