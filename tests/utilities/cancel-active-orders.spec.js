/**
 * Utility — Cancel Active Orders
 *
 * Logs in, navigates to "Mis pedidos" and cancels every order that is NOT
 * in one of the terminal/non-actionable statuses:
 *   - Cancelado(s)
 *   - Pago Rechazado
 *   - Pendiente de pago
 *
 * Run locally:
 *   npx playwright test tests/utilities/cancel-active-orders.spec.js --project=chromium --headed
 *
 * Requires EF_USER and EF_PASS to be set (via .env.qa or env vars).
 */
const { test, expect } = require('@playwright/test');

// Objetivo:
// Ejecutar una utilidad de limpieza para cancelar pedidos activos del usuario QA.
// Validaciones clave:
// 1) Identificacion de pedidos cancelables.
// 2) Ejecucion de cancelacion y verificacion de resultado por pedido.
const { LoginPage } = require('../../pages/login.page');
const { OrdersPage } = require('../../pages/orders.page');

const RUN_UTILITIES = process.env.RUN_UTILITIES === 'true';

test('@utility @orders @cancel cancel all active orders', async ({ page }) => {
    test.setTimeout(300000); // 5 min — large order history can take time
    test.skip(
        !RUN_UTILITIES,
        'Utility skipped by default. Run with RUN_UTILITIES=true when you explicitly need to cancel orders.'
    );

    const email = process.env.EF_USER;
    const password = process.env.EF_PASS;

    expect(email, 'EF_USER env var is required').toBeTruthy();
    expect(password, 'EF_PASS env var is required').toBeTruthy();

    const loginPage = new LoginPage(page);
    const ordersPage = new OrdersPage(page);

    await test.step('Login', async () => {
        await loginPage.login(email, password);
        const userMenuBtn = page.getByTestId('user-menu-activator');
        await expect(userMenuBtn).toBeVisible({ timeout: 15000 });
        await expect(userMenuBtn).toContainText(/hola/i, { timeout: 15000 });
        console.log('   ✅ Logged in');
    });

    await test.step('Navigate to Mis pedidos', async () => {
        await ordersPage.navigateToOrders(loginPage);
        console.log(`   ✅ On orders page: ${page.url()}`);
    });

    const summary = await test.step('Cancel all cancellable orders', async () => {
        return await ordersPage.cancelAllCancellableOrders();
    });

    await test.step('Report results', async () => {
        console.log('\n   ── Cancellation Summary ──────────────────');
        console.log(`   Total pages          : ${summary.totalPages}`);
        console.log(`   Total orders found   : ${summary.totalOrders}`);
        console.log(`   Active orders found  : ${summary.activeOrders}`);
        console.log(`   Cancelled            : ${summary.cancelled}`);
        console.log(`   Skipped (status)     : ${summary.skippedByStatus}`);
        console.log(`   Active without btn   : ${summary.skippedNoCancelBtn}`);
        console.log(`   Failed               : ${summary.failed}`);
        if (summary.activeOrders === 0) {
            console.log('   No active orders found — nothing to cancel.');
        }
        if (summary.failedOrders?.length) {
            console.log(`   Failed orders        : ${summary.failedOrders.join(', ')}`);
        }
        console.log('   ──────────────────────────────────────────\n');

        expect(
            summary.failed,
            `${summary.failed} active order(s) could not be cancelled: ${(summary.failedOrders || []).join(', ')}`
        ).toBe(0);
    });
});
