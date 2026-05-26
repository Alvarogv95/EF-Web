/**
 * Utility — Cancel Active Orders with Google OAuth
 *
 * Restores a stored Google session, navigates to "Mis pedidos" and cancels
 * every order that is not in a terminal/non-actionable status.
 *
 * Pre-requisite:
 *   npm run auth:setup:google
 *
 * Run locally:
 *   npx playwright test tests/utilities/cancel-active-orders-google.spec.js --project=chromium --headed
 *
 * If the stored Google session expires, regenerate it with:
 *   npm run auth:setup:google
 */
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { LoginPage } = require('../../pages/login.page');
const { OrdersPage } = require('../../pages/orders.page');

const GOOGLE_AUTH = path.join(__dirname, '../../playwright/.auth/google.json');
const RUN_UTILITIES = process.env.RUN_UTILITIES === 'true';

test.describe('Utility — Cancel Active Orders with Google OAuth', () => {
    if (fs.existsSync(GOOGLE_AUTH)) {
        test.use({ storageState: GOOGLE_AUTH });
    }

    test('@utility @orders @cancel cancel all active orders with google oauth', async ({ page }) => {
        test.setTimeout(300000); // 5 min — large order history can take time
        test.skip(
            !RUN_UTILITIES,
            'Utility skipped by default. Run with RUN_UTILITIES=true when you explicitly need to cancel orders.'
        );

        test.skip(
            !fs.existsSync(GOOGLE_AUTH),
            'Google OAuth storageState not found. Run: npm run auth:setup:google'
        );

        const loginPage = new LoginPage(page);
        const ordersPage = new OrdersPage(page);

        await test.step('Restore Google session', async () => {
            await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 20000 });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await loginPage.dismissBlockingOverlays();

            const userMenuBtn = page.getByTestId('user-menu-activator');
            const sessionRestored = await expect
                .poll(
                    async () => /hola/i.test(((await userMenuBtn.textContent().catch(() => '')) || '')),
                    { timeout: 10000 }
                )
                .toBe(true)
                .then(() => true)
                .catch(() => false);

            if (!sessionRestored) {
                test.skip(
                    true,
                    'Stored Google OAuth session appears expired or invalid. Run: npm run auth:setup:google'
                );
                return;
            }

            console.log('   ✅ Google session restored');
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
});
