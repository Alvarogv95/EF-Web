const { test, expect } = require('@playwright/test');
const { addFirstProductToCart } = require('../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../pages/components/secondary.cart');
const { MainCart } = require('../../pages/main.cart');
const { catalogPath } = require('../../helpers/routes.helper');

// Helper local: navega al catálogo, añade el primer producto y llega al carrito principal.
async function addProductAndOpenCart(page) {
    const secondaryCart = new SecondaryCart(page);

    await page.goto(catalogPath, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await addFirstProductToCart(page);
    await secondaryCart.waitForSecondaryCart();
    await secondaryCart.goToCart();
    await page.waitForLoadState('domcontentloaded');
    await expect(page, 'Should land on /shoppingcart after going to cart').toHaveURL(/shoppingcart/, { timeout: 15000 });
}

test.describe('Dedicatoria — Flujo desde el Carrito', () => {

    // Spec 1: El carrito muestra el aviso informativo "Añade tu dedicatoria en el
    // siguiente paso." confirmando que el flujo de dedicatoria existe pero está
    // diferido al paso de checkout. Valida que el SPA comunica correctamente al
    // usuario dónde ocurre la acción de escribir el mensaje.
    test('@smoke cart shows dedicatoria info text after adding a product', async ({ page }) => {
        test.setTimeout(90000);

        await test.step('navigate to catalog and add product to cart', async () => {
            await addProductAndOpenCart(page);
            console.log('   ✅ Product added and cart opened at /shoppingcart');
        });

        await test.step('validate dedicatoria info text is visible in cart', async () => {
            // El SPA muestra un párrafo informativo indicando que el mensaje de
            // dedicatoria se agrega en el siguiente paso (checkout), no en el carrito.
            const dedicatoriaInfo = page.getByText(/añade tu dedicatoria en el siguiente paso/i).first();
            await expect(
                dedicatoriaInfo,
                '"Añade tu dedicatoria en el siguiente paso" text should be visible in the cart'
            ).toBeVisible({ timeout: 10000 });
            console.log('   ✅ Dedicatoria info text visible in cart');
        });
    });

    // Spec 2: El botón "Continuar con la compra" es visible y está habilitado en
    // el carrito. Es el punto de entrada al flujo de dedicatoria (checkout).
    // Valida que el CTA existe, está operativo y no está deshabilitado por el
    // estado del carrito (sin fecha de entrega, sin dirección, etc.).
    test('@smoke cart shows enabled checkout CTA as gateway to dedicatoria step', async ({ page }) => {
        test.setTimeout(90000);
        const mainCart = new MainCart(page);

        await test.step('navigate to catalog and add product to cart', async () => {
            await addProductAndOpenCart(page);
            console.log('   ✅ Product added and cart opened');
        });

        await test.step('validate "Continuar con la compra" button is visible and enabled', async () => {
            await expect(
                mainCart.cartProceedToCheckoutButton,
                '"Continuar con la compra" button should be visible in the cart'
            ).toBeVisible({ timeout: 10000 });

            await expect(
                mainCart.cartProceedToCheckoutButton,
                '"Continuar con la compra" button should be enabled in the cart'
            ).toBeEnabled({ timeout: 5000 });

            console.log('   ✅ "Continuar con la compra" visible y habilitado');
        });
    });

    // Spec 3: El carrito muestra la sección "Agrega un detalle" con productos
    // complementarios (globos, chocolates, peluches, etc.) que acompañan al arreglo.
    // Valida que el upsell de add-ons se presenta correctamente al usuario antes
    // de llegar al paso de dedicatoria en el checkout.
    test('@smoke cart shows "Agrega un detalle" upsell section', async ({ page }) => {
        test.setTimeout(90000);

        await test.step('navigate to catalog and add product to cart', async () => {
            await addProductAndOpenCart(page);
            console.log('   ✅ Product added and cart opened');
        });

        await test.step('validate "Agrega un detalle" section is visible', async () => {
            // La sección de complementos aparece en el carrito como upsell de productos
            // adicionales. No es el campo de mensaje de dedicatoria (ese está en checkout).
            const upsellSection = page.getByText(/agrega un detalle/i).first();
            await expect(
                upsellSection,
                '"Agrega un detalle" upsell section should be visible in the cart'
            ).toBeVisible({ timeout: 10000 });
            console.log('   ✅ "Agrega un detalle" section visible in cart');
        });
    });

    // Spec 4 (fixme): El paso de dedicatoria en checkout tiene un textarea para el
    // mensaje, campos "¿Quién envía?" / "¿A quién va dirigido?" y el enlace
    // "Ver ejemplos de mensajes". Este spec documenta los elementos a validar
    // cuando el checkout esté desbloqueado en QA.
    //
    // BLOQUEADO: En QA, /checkout redirige al home. El CTA "Continuar con la compra"
    // puede abrir un date-picker o permanecer sin navegar. Activar cuando el entorno
    // permita alcanzar el stepper de checkout.
    test.fixme('@smoke checkout dedicatoria step has message textarea and sender fields', async ({ page }) => {
        test.setTimeout(120000);
        const mainCart = new MainCart(page);

        await test.step('navigate to catalog and add product to cart', async () => {
            await addProductAndOpenCart(page);
        });

        await test.step('proceed to checkout from cart', async () => {
            // El CTA puede abrir un dialog de "¿Cuándo lo entregamos?" antes de navegar.
            // collectCheckoutEntrySignals() maneja ese dialog y hace un segundo click si
            // se requiere seleccionar fecha.
            const signals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
            console.log(`   Checkout signals: ${JSON.stringify(signals)}`);
            expect(
                signals.navigatedToCheckout,
                'Should navigate to /checkout after clicking "Continuar con la compra"'
            ).toBe(true);
        });

        await test.step('validate dedicatoria step appears in checkout stepper', async () => {
            // El checkout usa Vuetify Stepper. El paso de dedicatoria puede aparecer
            // como paso activo o como step label visible en el stepper.
            const dedicatoriaStep = page.getByText(/agrega una dedicatoria|dedicatoria/i).first();
            await expect(
                dedicatoriaStep,
                'Dedicatoria step label should be visible in the checkout stepper'
            ).toBeVisible({ timeout: 30000 });
            await dedicatoriaStep.click().catch(() => {});
        });

        await test.step('validate dedicatoria form elements', async () => {
            // Textarea para el mensaje de dedicatoria
            const messageTextarea = page.locator('textarea').first();
            await expect(
                messageTextarea,
                'Message textarea should be visible in the dedicatoria step'
            ).toBeVisible({ timeout: 10000 });

            // Campos de remitente y destinatario
            const senderField = page.getByLabel(/¿quién envía\?|quién envía/i).first();
            const recipientField = page.getByLabel(/¿a quién va dirigido\?|a quién va/i).first();

            await expect(senderField, '"¿Quién envía?" field should be visible').toBeVisible({ timeout: 5000 });
            await expect(recipientField, '"¿A quién va dirigido?" field should be visible').toBeVisible({ timeout: 5000 });

            // Link de ejemplos de mensajes
            const examplesLink = page.getByText(/ver ejemplos de mensajes/i).first();
            await expect(
                examplesLink,
                '"Ver ejemplos de mensajes" link should be visible in the dedicatoria step'
            ).toBeVisible({ timeout: 5000 });

            console.log('   ✅ Textarea, sender field, recipient field y link de ejemplos visibles');
        });
    });

});
