const { expect } = require('@playwright/test');
const t = require('../helpers/storefront.testids');

const SCHEDULE_TIME_TEXT_RE = /\d{1,2}:\d{2}\s?(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s?(?:AM|PM)/i;

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del checkout

class Checkout {
    constructor(page) {

        //Locators left side  - steps
        this.page = page;
        this.titleCheckout = page.getByText(/Proceso de compra|Checkout/) // text "Checkout"
        this.yourPhone = page.getByText(/Your phone number|Confirma tu teléfono/) // step "Your phone"
        this.shippingAddress = page.getByText(/Shipping address|Elige a quién enviarlo/) // step "Shipping address"
        this.dateAndSchedule = page.getByText(/Date and schedule|Escoge un horario/) // step "Date and schedule"
        this.addMessage = page.getByText(/Add a message|Agrega una dedicatoria/) // step "Add a message"
        this.completeYouPayment = page.getByText(/Complete your payment|Completa el pago/) // step "Complete your payment"

        // Locators left side - step your phone number
        this.phoneInput = page
            .getByTestId(t.ui.phone)
            .locator('input')
            .first()
            .or(page.locator('input[type="tel"], input[inputmode="numeric"]').first());
        this.nextButton = page.getByRole('button', { name: /^Siguiente$/i }).first()
        this.phoneSummary = page.getByText(/\+52/i).first()

        // Locators left side - step shipping address
        // Esto solo será utilizado en caso de que el usuario ya tenga dirección guardada
        this.destinatario = page.locator('.text-ellipsis.cursor-pointer.body-2-semibold.md--body-1-semibold') // text
        this.direcccionDestinatario = page.locator('.w-100.d-flex.flex-column.overflow-hidden .body-2-regular.text-truncate') // text
        this.changeRecipientButton = page.getByRole('button', { name: /^Cambiar$/i }).first()

        // Locators left side - schedule
        this.scheduleOption = page.getByText(SCHEDULE_TIME_TEXT_RE).first()
        this.scheduleWarning = page.getByText(/¿A qué hora entregamos tu regalo\?/i)

        // Locators left side - dedication
        this.messageTextarea = page.locator('textarea').first()
        this.signatureInput = page.locator('input[placeholder="¿Quién envía?"]').first()
        this.examplesMessageButton = page.getByRole('button', { name: /ver ejemplos de mensajes/i }).first()

        // Locators left side - payment
        this.creditCardPaymentButton = page.getByRole('button', { name: /Tarjeta de crédito o débito/i }).first()
        this.paypalPaymentButton = page.getByRole('button', { name: /^PayPal$/i }).first()
        this.mercadoPagoPaymentButton = page.getByRole('button', { name: /Mercado Pago/i }).first()
        this.oxxoPaymentButton = page.getByRole('button', { name: /^OXXO$/i }).first()
        this.oxxoPaymentRadio = page.locator('input[value="oxxo"]').first()
        this.oxxoPaymentDescription = page.getByText(/Menciona el n[uú]mero de referencia|paga en cualquier OXXO|c[oó]digo de referencia/i)
        this.speiPaymentButton = page.getByRole('button', { name: /^SPEI$/i }).first()
        this.completePurchaseButton = page.getByRole('button', { name: /Completar compra/i }).first()

        // Locators right side - order summary
        this.orderSummary = page.getByText(/Resumen del pedido|Order Summary/).first()
        this.subtotalText = page.locator('.d-flex.lg--body-1-regular.body-2-regular.justify-space-between.text-black-primary')
        this.total = page.getByTestId(t.orderSummary.total).first();

        // locator right side - your products
        this.yourProductsText = page.getByText(/Your products|Tus productos/).first()
        this.imageProduct = page.locator('.v-col.v-col-12.d-flex.flex-column .v-img__img.v-img__img--contain').first() // src image product
        this.nameProduct = page.locator('.body-2-regular.text-black-primary.text-truncate').first() // text name product
        this.priceProduct = page.locator('.d-inline-flex.ga-1.text-black-primary.flex-column .currency__integer').first() // amount

    } // end constructor

    async waitForOverlayToClear(timeout = 5000) {
        await expect
            .poll(
                async () => {
                    return this.page
                        .locator('.v-overlay__scrim')
                        .evaluateAll((elements) => {
                            return elements.some((element) => {
                                const style = window.getComputedStyle(element);
                                const rect = element.getBoundingClientRect();
                                const visible = style.display !== 'none'
                                  && style.visibility !== 'hidden'
                                  && style.opacity !== '0'
                                  && rect.width > 0
                                  && rect.height > 0;
                                const blocksPointer = style.pointerEvents !== 'none';
                                return visible && blocksPointer;
                            });
                        })
                        .catch(() => false);
                },
                { timeout, message: 'Checkout overlay scrim remained active longer than expected.' }
            )
            .toBe(false);
    }

    async clickActionButton(locator, description) {
        await expect(locator, `The ${description} is not visible`).toBeVisible({ timeout: 10000 });
        await locator.scrollIntoViewIfNeeded().catch(() => {});

        for (let attempt = 0; attempt < 4; attempt++) {
            await this.waitForOverlayToClear(2500).catch(() => {});

            const clickedNormally = await locator
                .click({ timeout: 3000 })
                .then(() => true)
                .catch(() => false);
            if (clickedNormally) {
                return;
            }

            const clickedForced = await locator
                .click({ force: true, timeout: 3000 })
                .then(() => true)
                .catch(() => false);
            if (clickedForced) {
                return;
            }

            const activatedWithEnter = await locator
                .press('Enter')
                .then(() => true)
                .catch(() => false);
            if (activatedWithEnter) {
                return;
            }

            const activatedWithDomClick = await locator
                .evaluate((element) => element.click())
                .then(() => true)
                .catch(() => false);
            if (activatedWithDomClick) {
                return;
            }

            await this.page.keyboard.press('Escape').catch(() => {});
            await this.page.waitForTimeout(500);
        }

        throw new Error(`Could not activate ${description} after multiple retries.`);
    }

    async validateStepsVisible(){
        await expect(this.titleCheckout, 'The title "Checkout" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.yourPhone, 'The step "Your phone" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.shippingAddress, 'The step "Shipping address" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.dateAndSchedule, 'The step "Date and schedule" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.addMessage, 'The step "Add a message" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.completeYouPayment, 'The step "Complete your payment" is not visible').toBeVisible({ timeout: 10000 });
    } // end async function

    async validateOrdersSummaryInfo(){
        await expect(this.orderSummary, 'The text "Order summary" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.subtotalText, 'The "Subtotal" text in the order summary is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.total, 'The total amount in the order summary is not visible').toBeVisible({ timeout: 10000 });
    } // end async function

    async validateYourProductsInfo(){
        await expect(this.yourProductsText, 'The text "Your products" is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.imageProduct, 'The product image in the checkout is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.nameProduct, 'The product name in the checkout is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.priceProduct, 'The product price in the checkout is not visible').toBeVisible({ timeout: 10000 });
    }

    async validateVisibilityOfPhoneInput(){ //validate if the phone input is visible and can be filled
        await expect(this.phoneInput, 'The phone input is not visible').toBeVisible({ timeout: 10000 });
        await expect(this.phoneInput, 'The phone input is not enabled').toBeEnabled({ timeout: 10000 });
    }

    async tryOpenDirectlyToCheckout() {
        await this.page.goto('/checkout', { waitUntil: 'domcontentloaded' });
        await this.page.waitForLoadState('domcontentloaded').catch(() => {});
        return /\/checkout/.test(this.page.url());
    }

    async goDirectlyToCheckout() {
        const directCheckoutOpened = await this.tryOpenDirectlyToCheckout();
        expect(directCheckoutOpened, 'The direct checkout route is still not accessible in the current authenticated session').toBeTruthy();
    }

    async continuePhoneStep() {
        if (await this.phoneInput.isVisible().catch(() => false)) {
            const currentValue = await this.phoneInput.inputValue().catch(() => '');
            if (!currentValue.trim()) {
                await this.phoneInput.fill('8181234567');
            }
        }

        await this.clickVisibleNextButton('"Siguiente" button on the phone step');
        await expect(this.phoneSummary, 'The phone summary should remain visible after confirming the phone step').toBeVisible({ timeout: 10000 });
    }

    async getVisibleNextButton() {
        const nextButtons = this.page.getByRole('button', { name: /^Siguiente$/i });
        const count = await nextButtons.count().catch(() => 0);

        for (let index = 0; index < count; index++) {
            const candidate = nextButtons.nth(index);
            if (await candidate.isVisible().catch(() => false)) {
                return candidate;
            }
        }

        return nextButtons.first();
    }

    async clickVisibleNextButton(description = '"Siguiente" button') {
        const nextButton = await this.getVisibleNextButton();
        await expect(nextButton, `The ${description} is not visible`).toBeVisible({ timeout: 10000 });
        await this.clickActionButton(nextButton, description);
    }

    async getScheduleOptionLocators() {
        const scheduleCollections = [
            // Buscamos cualquier rango horario visible, sin depender de ventanas hardcodeadas.
            this.page
                .locator('button, label, [role="radio"], .v-selection-control, .cursor-pointer, [class*="cursor-pointer"]')
                .filter({ hasText: SCHEDULE_TIME_TEXT_RE }),
            this.page.getByText(SCHEDULE_TIME_TEXT_RE),
        ];

        const options = [];
        for (const collection of scheduleCollections) {
            const count = await collection.count().catch(() => 0);
            for (let index = 0; index < count; index++) {
                options.push(collection.nth(index));
            }
        }

        return options;
    }

    async isScheduleOptionAvailable(scheduleOption) {
        const visible = await scheduleOption.isVisible().catch(() => false);
        if (!visible) {
            return false;
        }

        return await scheduleOption
            .evaluate((element) => {
                const target = element.closest('button,label,[role="radio"],.v-selection-control,.cursor-pointer,[class*="cursor-pointer"]') || element;
                const style = window.getComputedStyle(target);
                const rect = target.getBoundingClientRect();
                const className = String(target.className || '');
                const disabledInput = target.querySelector?.('input:disabled, input[aria-disabled="true"]');

                const visible = style.display !== 'none'
                    && style.visibility !== 'hidden'
                    && rect.width > 0
                    && rect.height > 0;
                const disabled = target.hasAttribute('disabled')
                    || target.getAttribute('aria-disabled') === 'true'
                    || /disabled|inactive|unavailable/i.test(className)
                    || Boolean(disabledInput);

                return visible && !disabled;
            })
            .catch(() => false);
    }

    async getVisibleScheduleOption() {
        const scheduleOptions = await this.getScheduleOptionLocators();
        for (const candidate of scheduleOptions) {
            if (await this.isScheduleOptionAvailable(candidate)) {
                return candidate;
            }
        }

        return this.scheduleOption;
    }

    async clickScheduleOption(scheduleOption) {
        await scheduleOption.scrollIntoViewIfNeeded().catch(() => {});

        if (await scheduleOption.click({ timeout: 3000 }).then(() => true).catch(() => false)) {
            return true;
        }

        if (await scheduleOption.click({ force: true, timeout: 3000 }).then(() => true).catch(() => false)) {
            return true;
        }

        // En QA algunos horarios se renderizan como texto dentro de un control custom;
        // este fallback activa el control real que envuelve la opción disponible.
        const scheduleHandle = await scheduleOption.elementHandle({ timeout: 3000 }).catch(() => null);
        if (!scheduleHandle) {
            return false;
        }

        await scheduleHandle.evaluate((element) => {
            const interactiveTarget = element.closest('button,label,[role="radio"],.v-selection-control,.cursor-pointer,[class*="cursor-pointer"]');
            const input = interactiveTarget?.querySelector?.('input[type="radio"], input[type="checkbox"]')
                || element.parentElement?.querySelector?.('input[type="radio"], input[type="checkbox"]');
            const target = input || interactiveTarget || element;

            target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
            target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
            target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        }).catch(() => {});
        await scheduleHandle.dispose().catch(() => {});
        return true;
    }

    async isDedicationStepActive() {
        const examplesVisible = await this.examplesMessageButton.isVisible().catch(() => false);
        const textareaVisible = await this.messageTextarea.isVisible().catch(() => false);
        const signatureVisible = await this.signatureInput.isVisible().catch(() => false);
        return examplesVisible || textareaVisible || signatureVisible;
    }

    async isPaymentStepActive() {
        return await this.completePurchaseButton.isVisible().catch(() => false)
            || await this.creditCardPaymentButton.isVisible().catch(() => false)
            || await this.oxxoPaymentButton.isVisible().catch(() => false)
            || await this.paypalPaymentButton.isVisible().catch(() => false)
            || await this.mercadoPagoPaymentButton.isVisible().catch(() => false)
            || await this.speiPaymentButton.isVisible().catch(() => false)
            || await this.oxxoPaymentRadio.isVisible().catch(() => false);
    }

    async openScheduleStep() {
        for (let attempt = 0; attempt < 3; attempt++) {
            const visibleScheduleOption = await this.getVisibleScheduleOption();
            if (await visibleScheduleOption.isVisible().catch(() => false)) {
                return true;
            }

            await this.clickVisibleNextButton('"Siguiente" button while advancing to schedule');
            await this.page.waitForTimeout(2500);
        }

        const visibleScheduleOption = await this.getVisibleScheduleOption();
        // Return false instead of asserting — lets callers skip gracefully when QA env has no time slots.
        const scheduleVisible = await visibleScheduleOption
            .waitFor({ state: 'visible', timeout: 10000 })
            .then(() => true)
            .catch(() => false);
        return scheduleVisible;
    }

    async selectScheduleAndContinue() {
        const shippingCostLoader = this.page.getByText(/Calculando el costo de env[ií]o/i).first();
        await shippingCostLoader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

        const scheduleOptions = await this.getScheduleOptionLocators();
        expect(scheduleOptions.length, 'No delivery schedule options were found in the checkout step').toBeGreaterThan(0);

        for (const scheduleOption of scheduleOptions) {
            if (!(await this.isScheduleOptionAvailable(scheduleOption))) {
                continue;
            }

            const scheduleClicked = await this.clickScheduleOption(scheduleOption);
            if (!scheduleClicked) {
                continue;
            }
            await this.page.waitForTimeout(800);
            await this.clickVisibleNextButton('"Siguiente" button after selecting schedule');

            const advanced = await expect
                .poll(
                    async () => await this.isDedicationStepActive() || await this.isPaymentStepActive(),
                    { timeout: 8000, message: 'The checkout did not advance after selecting this schedule option' }
                )
                .toBeTruthy()
                .then(() => true)
                .catch(() => false);

            if (advanced) {
                return true;
            }

            // Si el sitio indica que no hay horario seleccionado, probamos la siguiente opción disponible.
            const scheduleWarningVisible = await this.scheduleWarning.isVisible().catch(() => false);
            if (!scheduleWarningVisible) {
                await this.page.waitForTimeout(500);
            }
        }

        throw new Error('No available delivery schedule option allowed checkout to continue.');
    }

    async fillDedicationAndContinue(message, signature) {
        // Fast-path: if the payment step is already active (QA envs that skip the dedication
        // step jump straight to payment after the schedule step), return immediately.
        const alreadyOnPayment = await this.completePurchaseButton.isVisible().catch(() => false)
            || await this.oxxoPaymentButton.isVisible().catch(() => false)
            || await this.oxxoPaymentRadio.isVisible().catch(() => false);
        if (alreadyOnPayment) {
            return;
        }

        // The textarea may not be immediately visible if:
        //   (a) we are still on the schedule step (transition not yet complete), or
        //   (b) the dedication form is collapsed behind an accordion that needs a click.
        const textareaReady = await this.messageTextarea.isVisible().catch(() => false);
        if (!textareaReady) {
            // Check if the schedule time slots are still visible — if so, the "Siguiente"
            // button on the schedule step may not have advanced the checkout yet.
            const scheduleStillActive = await this.getVisibleScheduleOption()
                .then((loc) => loc.isVisible().catch(() => false))
                .catch(() => false);

            if (scheduleStillActive) {
                // Try clicking "Siguiente" again to advance from the schedule step.
                await this.clickVisibleNextButton('retry "Siguiente" to advance from schedule step').catch(() => {});
                await this.page.waitForTimeout(2000);
            }

            // After waiting, check again if payment step appeared (dedication may be skipped).
            const nowOnPayment = await this.completePurchaseButton.isVisible().catch(() => false)
                || await this.oxxoPaymentButton.isVisible().catch(() => false);
            if (nowOnPayment) {
                return;
            }
        }
        await expect(this.messageTextarea, 'The dedication message textarea is not visible').toBeVisible({ timeout: 10000 });
        await this.messageTextarea.fill(message);
        await expect(this.signatureInput, 'The dedication signature input is not visible').toBeVisible({ timeout: 10000 });
        await this.signatureInput.fill(signature);
        await this.clickVisibleNextButton('"Siguiente" button on dedication step');
        await expect(this.completePurchaseButton, 'The payment step did not become visible after saving the dedication').toBeVisible({ timeout: 10000 });
    }

    async selectOxxoPayment() {
        const oxxoOptionVisible = await expect
            .poll(
                async () => {
                    const buttonVisible = await this.oxxoPaymentButton.isVisible().catch(() => false);
                    const radioVisible = await this.oxxoPaymentRadio.isVisible().catch(() => false);
                    return buttonVisible || radioVisible;
                },
                {
                    timeout: 15000,
                    message: 'OXXO payment option is not visible. Checkout may not be on the payment step yet.',
                }
            )
            .toBeTruthy()
            .then(() => true)
            .catch(() => false);

        if (!oxxoOptionVisible) {
            throw new Error('Could not select OXXO because payment options were not rendered.');
        }

        if (await this.oxxoPaymentButton.isVisible().catch(() => false)) {
            await this.clickActionButton(this.oxxoPaymentButton, 'OXXO payment option');
        }

        await this.oxxoPaymentRadio.check({ force: true, timeout: 5000 }).catch(async () => {
            await this.oxxoPaymentRadio.click({ force: true, timeout: 5000 });
        });
        const hasOxxoDescription = await this.oxxoPaymentDescription.isVisible().catch(() => false);
        const oxxoStillChecked = await this.oxxoPaymentRadio.isChecked().catch(() => false);
        expect(
            hasOxxoDescription || oxxoStillChecked,
            'OXXO selection should persist and expose either instructions text or a checked payment control'
        ).toBeTruthy();
    }

    async getCurrencyAmount(locator) {
        const stableLocator = locator.first();

        const extractAmount = async () => {
            const currencyIntegerLocator = stableLocator.locator('.currency__integer');
            const currencyIntegerParts = await currencyIntegerLocator.allTextContents().catch(() => []);
            const normalizedParts = currencyIntegerParts
                .map((part) => part.replace(/\s+/g, '').replace(/[^0-9]/g, ''))
                .filter(Boolean);

            if (normalizedParts.length > 1 && normalizedParts[normalizedParts.length - 1].length <= 2) {
                normalizedParts.pop();
            }

            const joinedIntegers = normalizedParts.join('');
            if (joinedIntegers) {
                return joinedIntegers;
            }

            const rawText = ((await stableLocator.textContent({ timeout: 1000 }).catch(() => '')) || '').replace(/\s+/g, '');
            const rawDigits = (rawText.match(/\d+/g) || []).filter(Boolean);
            if (rawDigits.length > 1 && rawDigits[rawDigits.length - 1].length <= 2) {
                rawDigits.pop();
            }

            const joinedRawDigits = rawDigits.join('');
            return joinedRawDigits;
        };

        await expect
            .poll(async () => extractAmount(), {
                message: 'The checkout currency amount is not available yet',
                timeout: 15000,
            })
            .not.toBe('');

        return await extractAmount();
    }
    
    // your products
    async getProductName(){
        return (await this.nameProduct.textContent())?.trim();
    }

    async getProductImageSrc(){
        return await this.imageProduct.getAttribute('src');
    }

    async getProductPrice(){
        return (await this.priceProduct.textContent())?.trim();
    }

    // order sumary final total
    async getTotalAmount(){
        return (await this.total.textContent())?.trim();
    }

    async getTotalAmountInteger() {
        return await this.getCurrencyAmount(this.total);
    }

} // end class 

module.exports = { Checkout };
