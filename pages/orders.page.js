const { expect } = require('@playwright/test');
const t = require('../helpers/storefront.testids');

// Statuses that should NOT be cancelled — already terminal or pending payment.
const NON_CANCELLABLE_STATUSES = [
    /^cancelado[s]?$/i,
    /^pendiente de pago$/i,
    /^pago rechazado$/i,
];

function isNonCancellable(statusText) {
    return NON_CANCELLABLE_STATUSES.some((re) => re.test(statusText.trim()));
}

class OrdersPage {
    constructor(page) {
        this.page = page;

        this.ordersUrl = '/clients/orders';

        // Each order is an <article> card inside the orders list
        this.orderCards = page.locator('article.d-flex.flex-row.bg-white');

        // Pagination — "next" page button (aria-current tracks active page)
        this.paginationItems = page.locator('.v-pagination__item button');

        // Confirmation dialog after clicking cancel
        this.confirmationDialog = page
            .getByRole('dialog')
            .filter({ hasText: /cancelar|¿est[aá]s seguro|confirmar/i })
            .first();

        this.confirmCancelBtn = this.confirmationDialog
            .getByRole('button', { name: /confirmar|cancelar pedido|s[íi],?\s*cancelar|aceptar/i })
            .first();

        // Order detail surface
        this.orderDetailTitle = page.getByRole('heading', { level: 1, name: /Pedido #/i }).first();
        this.orderDetailPaymentSectionTitle = page.getByRole('heading', { level: 2, name: /Detalles del pago/i }).first();
        this.orderDetailShippingSectionTitle = page.getByRole('heading', { level: 2, name: /Datos de env[ií]o/i }).first();
        this.orderDetailProductsSectionTitle = page.getByRole('heading', { level: 2, name: /Tus productos/i }).first();
        this.orderDetailCloseButton = page.getByRole('button', { name: /cerrar ventana deslizante/i }).first();
        this.orderDetailCancelButton = page.getByRole('button', { name: /^Cancelar pedido$/i }).first();
    }

    /**
     * Navigates to "Mis pedidos" via user menu link (href=/clients/orders).
     * Falls back to direct URL if the menu link is not found.
     */
    async navigateToOrders(loginPage) {
        await loginPage.openUserMenu();
        if (typeof loginPage.dismissBlockingOverlays === 'function') {
            await loginPage.dismissBlockingOverlays();
        }
        if (typeof loginPage.hasVisibleSessionEntry === 'function' && !(await loginPage.hasVisibleSessionEntry())) {
            await loginPage.openUserMenu();
        }

        const ordersLink = this.page.locator('a[href="/clients/orders"]').first();
        const ordersMenuItem = this.page.getByTestId(t.auth.myOrders).first();
        const linkVisible = await ordersLink.isVisible().catch(() => false);
        const menuItemVisible = await ordersMenuItem.isVisible().catch(() => false);

        if (menuItemVisible) {
            await ordersMenuItem.click();
        } else if (linkVisible) {
            await ordersLink.click();
        } else {
            await this.page.keyboard.press('Escape').catch(() => {});
            await this.page.goto(this.ordersUrl, { waitUntil: 'domcontentloaded' });
        }

        await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        await expect(this.page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
    }

    /**
     * Returns the text of the status <h3> inside an order card.
     */
    async getOrderStatus(orderCard) {
        const h3 = orderCard.locator('h3').first();
        const visible = await h3.isVisible().catch(() => false);
        if (!visible) return '';
        return (await h3.textContent().catch(() => '')).trim();
    }

    /**
     * Returns the order number text (h2) inside an order card.
     */
    async getOrderNumber(orderCard) {
        const h2 = orderCard.locator('h2').first();
        return (await h2.textContent().catch(() => '')).trim();
    }

    async getOrderCardText(orderCard) {
        return ((await orderCard.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    }

    async findOrderCard({ orderNumber = '', referenceValue = '', expectedTotal = '' } = {}) {
        const normalizedOrderNumber = String(orderNumber || '').trim();
        const normalizedReference = String(referenceValue || '').replace(/\D/g, '');
        const normalizedExpectedTotal = String(expectedTotal || '').replace(/\D/g, '');
        const count = await this.orderCards.count().catch(() => 0);

        for (let index = 0; index < count; index++) {
            const candidate = this.orderCards.nth(index);
            const candidateOrderNumber = await this.getOrderNumber(candidate);
            const candidateText = await this.getOrderCardText(candidate);
            const candidateDigits = candidateText.replace(/\D/g, '');

            if (normalizedOrderNumber && candidateOrderNumber.includes(normalizedOrderNumber)) {
                return candidate;
            }

            if (normalizedReference && candidateDigits.includes(normalizedReference)) {
                return candidate;
            }

            if (normalizedExpectedTotal && candidateDigits.includes(normalizedExpectedTotal)) {
                return candidate;
            }
        }

        return null;
    }

    getOrderDetailTriggers(orderCard) {
        return [
            orderCard.locator('a[href*="/clients/orders/"]').first(),
            orderCard.getByRole('link', { name: /detalle|ver pedido|ver detalle|seguimiento|consultar/i }).first(),
            orderCard.getByRole('button', { name: /detalle|ver pedido|ver detalle|seguimiento|consultar/i }).first(),
            orderCard.locator('h2').first(),
            orderCard,
        ];
    }

    async waitForOrderDetailView({ previousUrl = '', orderNumber = '', referenceValue = '' } = {}) {
        const normalizedOrderNumber = String(orderNumber || '').trim();
        const normalizedReference = String(referenceValue || '').replace(/\D/g, '');

        return await expect
            .poll(
                async () => {
                    const currentUrl = this.page.url();
                    const currentText = ((await this.page.evaluate(() => document.body?.innerText || '').catch(() => '')) || '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    const currentDigits = currentText.replace(/\D/g, '');
                    const detailUrlDetected = /\/clients\/orders\/[^/?#]+/i.test(currentUrl) && currentUrl !== previousUrl;
                    const orderNumberVisible = normalizedOrderNumber ? currentText.includes(normalizedOrderNumber) : false;
                    const referenceVisible = normalizedReference ? currentDigits.includes(normalizedReference) : false;
                    const detailHeaderVisible = await this.orderDetailTitle.isVisible().catch(() => false);
                    const paymentSectionVisible = await this.orderDetailPaymentSectionTitle.isVisible().catch(() => false);
                    const shippingSectionVisible = await this.orderDetailShippingSectionTitle.isVisible().catch(() => false);
                    const productsSectionVisible = await this.orderDetailProductsSectionTitle.isVisible().catch(() => false);
                    const closeButtonVisible = await this.orderDetailCloseButton.isVisible().catch(() => false);

                    return detailUrlDetected
                        || (detailHeaderVisible && (paymentSectionVisible || shippingSectionVisible || productsSectionVisible || closeButtonVisible))
                        || ((orderNumberVisible || referenceVisible) && (paymentSectionVisible || closeButtonVisible));
                },
                {
                    timeout: 15000,
                    message: 'Order detail view did not open after trying available order-card triggers.',
                }
            )
            .toBeTruthy()
            .then(() => true)
            .catch(() => false);
    }

    async openOrderDetail(orderCard, { orderNumber = '', referenceValue = '' } = {}) {
        const previousUrl = this.page.url();
        const triggers = this.getOrderDetailTriggers(orderCard);

        for (const trigger of triggers) {
            const triggerVisible = await trigger.isVisible().catch(() => false);
            if (!triggerVisible) {
                continue;
            }

            await trigger.scrollIntoViewIfNeeded().catch(() => {});
            const clickedNormally = await trigger.click({ timeout: 5000 }).then(() => true).catch(() => false);
            if (!clickedNormally) {
                const clickedForced = await trigger.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
                if (!clickedForced) {
                    await trigger.press('Enter').catch(() => {});
                }
            }

            const detailOpened = await this.waitForOrderDetailView({
                previousUrl,
                orderNumber,
                referenceValue,
            });

            if (detailOpened) {
                await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
                return true;
            }

            if (this.page.url() !== previousUrl) {
                await this.page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
                await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            }
        }

        return false;
    }

    async assertOrdersPageVisible() {
        await expect(this.page).toHaveURL(/\/clients\/orders/, { timeout: 10000 });
        await expect(this.orderCards.first()).toBeVisible({ timeout: 10000 });
    }

    async closeOrderDetailIfOpen() {
        if (await this.orderDetailCloseButton.isVisible().catch(() => false)) {
            await this.orderDetailCloseButton.click({ timeout: 5000 }).catch(async () => {
                await this.orderDetailCloseButton.click({ force: true, timeout: 5000 }).catch(() => {});
            });
            await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await this.page.waitForTimeout(300);
            return;
        }

        if (/\/clients\/orders\/[^/?#]+/i.test(this.page.url())) {
            await this.page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
            await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        }
    }

    async completeCancellationFromButton(cancelBtn, label) {
        await cancelBtn.scrollIntoViewIfNeeded().catch(() => {});
        await cancelBtn.click({ timeout: 5000 }).catch(async () => {
            await cancelBtn.click({ force: true, timeout: 5000 }).catch(() => {});
        });

        // Handle confirmation dialog
        const dialogAppeared = await this.confirmationDialog
            .waitFor({ state: 'visible', timeout: 5000 })
            .then(() => true)
            .catch(() => false);

        if (dialogAppeared) {
            const cancelReasonOption = this.confirmationDialog.getByText(/Ya no lo necesito/i).first();
            if (await cancelReasonOption.isVisible().catch(() => false)) {
                await cancelReasonOption.click({ timeout: 5000 }).catch(async () => {
                    await cancelReasonOption.click({ force: true, timeout: 5000 }).catch(() => {});
                });
            }

            const confirmVisible = await this.confirmCancelBtn.isVisible().catch(() => false);
            if (confirmVisible) {
                await this.confirmCancelBtn.click({ timeout: 5000 });
                await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
                await expect(this.confirmationDialog).toBeHidden({ timeout: 15000 }).catch(() => {});
                console.log(`   ${label} ✅ Cancelled and confirmed.`);
                return true;
            }

            await this.page.keyboard.press('Escape').catch(() => {});
            console.log(`   ${label} ⚠️ Dialog appeared but no confirm button found.`);
            return false;
        }

        // No dialog — some flows cancel immediately
        await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        console.log(`   ${label} ✅ Cancelled (no confirmation dialog).`);
        return true;
    }

    /**
     * Attempts to cancel a single order card.
     * Returns true if cancellation completed, false otherwise.
     */
    async cancelOrder(orderCard, label) {
        const cancelBtn = orderCard
            .getByRole('button', { name: /cancelar/i })
            .first();

        const cancelBtnVisible = await cancelBtn.isVisible().catch(() => false);

        if (cancelBtnVisible) {
            return await this.completeCancellationFromButton(cancelBtn, label);
        }

        const orderNumber = await this.getOrderNumber(orderCard);
        const detailOpened = await this.openOrderDetail(orderCard, { orderNumber });

        if (!detailOpened) {
            return false;
        }

        const detailCancelVisible = await this.orderDetailCancelButton.isVisible().catch(() => false);
        if (!detailCancelVisible) {
            await this.closeOrderDetailIfOpen();
            return false;
        }

        const cancelled = await this.completeCancellationFromButton(this.orderDetailCancelButton, label);
        await this.closeOrderDetailIfOpen();
        return cancelled;
    }

    /**
     * Returns the current active page number from pagination, or null if not found.
     */
    async getCurrentPage() {
        const active = this.page.locator('.v-pagination__item button[aria-current="true"]').first();
        const visible = await active.isVisible().catch(() => false);
        if (!visible) return null;
        const text = await active.textContent().catch(() => '');
        return parseInt(text.trim(), 10) || null;
    }

    /**
     * Returns the highest page number visible in pagination.
     */
    async getLastPage() {
        const items = this.paginationItems;
        const count = await items.count();
        if (count === 0) return 1;

        let max = 1;
        for (let i = 0; i < count; i++) {
            const text = await items.nth(i).textContent().catch(() => '');
            const n = parseInt(text.trim(), 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    /**
     * Navigates to a specific page number in the pagination.
     */
    async goToPage(pageNumber) {
        const btn = this.paginationItems.filter({ hasText: new RegExp(`^${pageNumber}$`) }).first();
        const visible = await btn.isVisible().catch(() => false);
        if (!visible) return false;

        await btn.click({ timeout: 5000 });
        await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        await this.page.waitForTimeout(500);
        return true;
    }

    /**
     * Iterates ALL pages and cancels every order not in the terminal statuses.
     * Returns a summary object.
     */
    async cancelAllCancellableOrders() {
        const summary = {
            totalPages: 0,
            totalOrders: 0,
            activeOrders: 0,
            cancelled: 0,
            skippedByStatus: 0,
            skippedNoCancelBtn: 0,
            failed: 0,
            failedOrders: [],
        };

        // Wait for the first order card or empty state
        const firstCard = this.orderCards.first();
        const hasOrders = await firstCard.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);

        if (!hasOrders) {
            const emptyText = await this.page.getByText(/no tienes pedidos|no hay pedidos|sin pedidos/i).first().isVisible().catch(() => false);
            if (emptyText) {
                console.log('   No orders found — empty state visible.');
            } else {
                console.log('   No order cards found in the DOM.');
            }
            return summary;
        }

        const lastPage = await this.getLastPage();
        summary.totalPages = lastPage;
        console.log(`\n   📋 Total pages: ${lastPage}\n`);

        for (let p = 1; p <= lastPage; p++) {
            if (p > 1) {
                const navigated = await this.goToPage(p);
                if (!navigated) {
                    console.log(`   ⚠️ Could not navigate to page ${p}, stopping.`);
                    break;
                }
            }

            const count = await this.orderCards.count();
            console.log(`   ── Page ${p}/${lastPage} — ${count} orders ──`);
            summary.totalOrders += count;

            for (let i = 0; i < count; i++) {
                const card = this.orderCards.nth(i);
                const orderNum = await this.getOrderNumber(card);
                const status = await this.getOrderStatus(card);
                const label = `[${orderNum || `#${i + 1}`}] (${status || 'unknown status'})`;

                if (status && isNonCancellable(status)) {
                    console.log(`   ${label} → Skip (non-cancellable status)`);
                    summary.skippedByStatus++;
                    continue;
                }

                summary.activeOrders++;
                console.log(`   ${label} → Attempting cancel...`);
                const result = await this.cancelOrder(card, label);

                if (result) {
                    summary.cancelled++;
                    await this.page.waitForTimeout(300);
                } else {
                    const hasCancelBtn = await card.getByRole('button', { name: /cancelar/i }).first().isVisible().catch(() => false);
                    if (!hasCancelBtn) {
                        summary.skippedNoCancelBtn++;
                        summary.failed++;
                        summary.failedOrders.push(label);
                        console.log(`   ${label} → Failed (active order without available cancel action)`);
                    } else {
                        summary.failed++;
                        summary.failedOrders.push(label);
                        console.log(`   ${label} → Failed`);
                    }
                }
            }
        }

        return summary;
    }
}

module.exports = { OrdersPage };
