/**
 * test-id expuestos en ef-storefront-web (atributo test-id en Vue).
 * Playwright: use: { testIdAttribute: 'test-id' } → page.getByTestId('…')
 *
 * Inventario alineado con el repo: https://github.com/enviaflores/ef-storefront-web
 * Si añades hooks en el front, actualiza esta lista para el framework QA.
 */
module.exports = {
    delivery: {
        state: 'input-state',
        city: 'input-city',
        deliveryBlockActivator: 'btn-activator-delivery-block-select',
        searchItemsHome: 'btn-searchitems-home-delivery',
        addressSelect: 'delivery-address-select',
        nextMonth: 'btn-next-month',
    },
    homeMegamenu: {
        userMenu: 'user-menu-activator',
        cartIcon: 'shopping-cart-icon',
    },
    cart: {
        icon: 'shopping-cart-icon',
        addedBadge: 'shopping-cart-added',
        goToCart: 'shopping-cart-gotocart',
        item: 'shopping-cart-item',
        removeProduct: 'remove-product-button',
        couponTrigger: 'shopping-cart-coupon',
    },
    product: {
        addToCartIcon: 'add-to-cart-icon',
        addToCartButton: 'add-to-cart-button',
    },
    coupon: {
        input: 'coupon-input',
        apply: 'apply-coupon-button',
    },
    orderSummary: {
        expander: 'order-summary-expander',
        subtotal: 'order-subtotal',
        couponDiscount: 'coupon-discount',
        total: 'order-total',
        appliedCode: 'applied-coupon-code',
    },
    auth: {
        userMenuActivator: 'user-menu-activator',
        login: 'user-menu-login',
        signup: 'user-menu-signup',
        logout: 'user-menu-logout',
        myAccount: 'user-menu-myaccount',
        myOrders: 'user-menu-myorders',
        rewards: 'user-menu-rewards',
        helpCenter: 'user-menu-helpcenter',
        email: 'input-email',
        password: 'input-userpass',
        signInSubmit: 'btn-login',
        name: 'input-name',
        lastname: 'input-lastname',
        radioFemale: 'radio-female',
        radioMale: 'radio-male',
        radioNeutral: 'radio-neutral',
        createAccount: 'btn-create-account',
        socialGoogle: 'btn-social-google',
        socialFacebook: 'btn-social-facebook',
        socialApple: 'btn-social-apple',
    },
    locale: {
        english: 'locale-settings-lang-en',
    },
    ui: {
        dialogClose: 'close-button',
        phone: 'input-phone',
    },
};
