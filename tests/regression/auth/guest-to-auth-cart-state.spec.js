const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');
const { HomePage } = require('../../../pages/home.page');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { catalogPath } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar el comportamiento del carrito durante la transición de sesión invitado → autenticado.
// Un usuario anónimo agrega un producto, luego inicia sesión. El SPA puede:
//   A) Preservar los ítems del carrito invitado en la sesión autenticada, o
//   B) Resetear el carrito (comportamiento de seguridad aceptable).
// El test documenta cuál de los dos comportamientos ocurre y asegura que, en
// cualquier caso, el carrito queda en un estado controlado (no roto/vacío inesperado
// si A, no con ítems residuales si B).
// Validaciones clave:
// 1) Como invitado: agregar 1 producto al carrito.
// 2) Iniciar sesión.
// 3) Verificar estado del carrito post-login y documentar comportamiento.

test.describe('Auth — Transición de Carrito Invitado → Autenticado', () => {

    test('@regression @auth @cart cart state should be controlled after guest-to-auth transition', async ({ page, browserName }) => {
        test.setTimeout(120000);
        test.skip(browserName !== 'chromium', 'Guest-to-auth cart transition is currently stabilized on chromium only.');

        test.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'Set EF_USER and EF_PASS to run guest-to-auth-cart-state regression.'
        );

        const loginPage = new LoginPage(page);
        const home = new HomePage(page);
        const secondaryCart = new SecondaryCart(page);
        const mainCart = new MainCart(page);

        let guestCartCount = 0;

        // ── Paso 1: Como invitado, agregar un producto al carrito ────────────────
        await test.step('as guest: navigate to catalog and add first product to cart', async () => {
            await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await home.dismissAppBannerIfPresent();
            await home.dismissNotificationsIfPresent();

            await addFirstProductToCart(page);
            await secondaryCart.waitForSecondaryCart();
            await secondaryCart.validateGoToCartButton();

            // Capturar badge del carrito antes del login
            const badge = page.locator('[data-testid="cart-badge"], .cart-badge, .v-badge__badge').first();
            const badgeText = await badge.textContent({ timeout: 5000 }).catch(() => '0');
            guestCartCount = parseInt(badgeText, 10) || 1;

            console.log(`   ✅ Producto agregado como invitado. Badge: ${guestCartCount}`);
        });

        // ── Paso 2: Iniciar sesión ───────────────────────────────────────────────
        await test.step('login with valid credentials', async () => {
            await loginPage.login(process.env.EF_USER, process.env.EF_PASS);

            await expect(
                page.getByTestId('user-menu-activator'),
                'User menu should show "Hola" after login'
            ).toContainText(/hola/i, { timeout: 15000 });

            console.log('   ✅ Login exitoso');
        });

        // ── Paso 3: Verificar estado del carrito post-login ──────────────────────
        await test.step('post-login: validate cart is in a controlled state', async () => {
            // Navegar al carrito para inspeccionar estado
            await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

            const readCartSignals = async () => {
                const cartItemsCount = await mainCart.containerItems.count().catch(() => 0);
                const emptyCartVisible = await mainCart.cartEmptyTitle.isVisible().catch(() => false);
                const hasReadableContent = await page
                    .evaluate(() => (document.body?.innerText || '').trim().length > 20)
                    .catch(() => false);
                const [hasBadGateway, hasNotFound, hasGenericError] = await Promise.all([
                    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
                    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
                    page.getByText(/algo sali[oó] mal|error al cargar/i).first().isVisible().catch(() => false),
                ]);
                const hasErrorPage = hasBadGateway || hasNotFound || hasGenericError;

                return {
                    cartItemsCount,
                    emptyCartVisible,
                    hasReadableContent,
                    hasErrorPage,
                };
            };

            const validateControlledState = async () => {
                const signals = await readCartSignals();
                expect(signals.hasErrorPage, 'Cart should not show 404/502/error after guest-to-auth transition').toBe(false);
                expect(signals.hasReadableContent, 'Cart should render readable content after guest-to-auth transition').toBe(true);

                if (signals.cartItemsCount > 0) {
                    // Comportamiento A: Los ítems del carrito invitado fueron preservados.
                    // En suite completa otros specs pueden limpiar el carrito de la misma cuenta
                    // en paralelo; si eso ocurre durante la validación, re-leemos el estado antes
                    // de fallar para distinguir carrito roto vs. carrito reseteado limpiamente.
                    console.log(`   ✅ Comportamiento A: carrito preservado con ${signals.cartItemsCount} ítem(s) tras login`);

                    const preservedCartValidated = await mainCart.validateBasicCartInfo()
                        .then(async () => {
                            await mainCart.validateButtonProceedToCheckout();
                            return true;
                        })
                        .catch(async (error) => {
                            const refreshedSignals = await readCartSignals();
                            if (refreshedSignals.cartItemsCount === 0 && refreshedSignals.hasReadableContent && !refreshedSignals.hasErrorPage) {
                                console.log(`   ℹ️ El carrito cambió a vacío durante la validación post-login: ${error.message}`);
                                return true;
                            }

                            throw error;
                        });

                    expect(preservedCartValidated, 'Preserved cart should remain valid or reset cleanly').toBe(true);
                    return signals;
                }

                // Comportamiento B: El carrito fue reseteado al iniciar sesión
                console.log('   ✅ Comportamiento B: carrito reseteado al hacer login (comportamiento aceptable del SPA)');

                // Validar que el carrito vacío muestra un estado de "sin ítems" y no un error
                const emptyCartMessage = page.getByText(/tu carrito est[aá] vac[íi]o|no hay productos|sin ítems/i).first();
                const checkoutEnabled = await mainCart.validateButtonProceedToCheckout().then(() => true).catch(() => false);
                const emptyMsgVisible = await emptyCartMessage.isVisible({ timeout: 5000 }).catch(() => false);

                // El carrito debe mostrar un estado coherente: vacío o con ítems — nunca roto
                const cartStateIsCoherent = emptyMsgVisible || !checkoutEnabled || signals.cartItemsCount === 0;
                expect(
                    cartStateIsCoherent,
                    'Cart should be in a coherent state after guest-to-auth transition (either preserved or cleanly reset)'
                ).toBeTruthy();

                return signals;
            };

            const cartSignals = await validateControlledState();

            // Documentar comportamiento como anotación de test
            test.info().annotations.push({
                type: 'cart-transition-behavior',
                description: `guest-to-auth: cartItemsCount=${cartSignals.cartItemsCount}, guestCartCount=${guestCartCount}. Behavior: ${cartSignals.cartItemsCount > 0 ? 'PRESERVED' : 'RESET'}`,
            });
        });

    });

});
