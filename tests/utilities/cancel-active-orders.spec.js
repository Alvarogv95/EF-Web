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

test('@utility cancel all active orders', async ({ page }) => {
    test.setTimeout(300000); // 5 min — large order history can take time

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
        console.log(`   Cancelled            : ${summary.cancelled}`);
        console.log(`   Skipped (status)     : ${summary.skippedByStatus}`);
        console.log(`   Skipped (no btn)     : ${summary.skippedNoCancelBtn}`);
        console.log(`   Failed               : ${summary.failed}`);
        console.log('   ──────────────────────────────────────────\n');

        expect(
            summary.failed,
            `${summary.failed} order(s) had a cancel button but cancellation did not complete`
        ).toBe(0);
    });
});
