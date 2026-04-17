const {
    catalogListingPath,
    productDetailPath,
    faqPath,
    STATIC_ROUTES,
} = require('./storefront.routes');

const catalogPath = process.env.CATALOG_PATH || '/florerias-nuevo-leon/monterrey';

module.exports = {
    catalogPath,
    catalogListingPath: () => catalogListingPath(catalogPath),
    productDetailPath: sku => productDetailPath(sku, catalogPath),
    faqPath,
    STATIC_ROUTES,
};
