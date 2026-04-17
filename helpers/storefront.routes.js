/**
 * Patrones de ruta del storefront Nuxt (ef-storefront-web → pages/).
 * Mantener alineado con: https://github.com/enviaflores/ef-storefront-web
 *
 * Ejemplos reales usan segmentos como /florerias-nuevo-leon/monterrey (ver CATALOG_PATH).
 */

function defaultCatalogBase() {
    return process.env.CATALOG_PATH || '/florerias-nuevo-leon/monterrey';
}

function trimSlashes(s) {
    return String(s).replace(/^\/+|\/+$/g, '');
}

/**
 * @param {string} [catalogBase] — ej. /florerias-nuevo-leon/monterrey
 * @returns {string} ruta del listado tienda+ciudad
 */
function catalogListingPath(catalogBase = defaultCatalogBase()) {
    const base = trimSlashes(catalogBase);
    return `/${base}`;
}

/**
 * PDP: /{store}/{city}/{sku}
 * @param {string} sku
 * @param {string} [catalogBase]
 */
function productDetailPath(sku, catalogBase = defaultCatalogBase()) {
    const base = trimSlashes(catalogBase);
    const skuClean = trimSlashes(sku);
    return `/${base}/${skuClean}`;
}

/**
 * @param {string|number} id
 */
function faqPath(id) {
    return `/faq/${id}`;
}

/** Rutas estáticas conocidas en pages/*.vue */
const STATIC_ROUTES = {
    home: '/',
    shoppingCart: '/shoppingcart',
    checkout: '/checkout',
    cobertura: '/cobertura',
    serviciosYEventos: '/servicios-y-eventos',
    faqIndex: '/faq',
};

module.exports = {
    defaultCatalogBase,
    catalogListingPath,
    productDetailPath,
    faqPath,
    STATIC_ROUTES,
};
