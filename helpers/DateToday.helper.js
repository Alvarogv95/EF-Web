const { expect } = require('@playwright/test');
const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

async function getLocatorText(locator, timeout = 1000) {
    return ((await locator.textContent({ timeout }).catch(() => '')) || '').trim();
}

async function hasAnySelectedDeliveryDate(page) {
    const dateButtons = page.getByTestId('btn-activator-delivery-block-select');
    const count = await dateButtons.count().catch(() => 0);

    if (count === 0) {
        return false;
    }

    for (let index = 0; index < count; index++) {
        const candidate = dateButtons.nth(index);
        const text = await getLocatorText(candidate);
        if (Boolean(text) && !DELIVERY_DATE_PLACEHOLDER.test(text)) {
            return true;
        }
    }

    return false;
}

async function getDeliveryDateButton(page) {
    const dateButtonByTestId = page.getByTestId('btn-activator-delivery-block-select');
    const buttonCount = await dateButtonByTestId.count().catch(() => 0);

    if (buttonCount === 0) {
        return page.getByRole('button', { name: /fecha de entrega/i }).first();
    }

    if (buttonCount === 1) {
        return dateButtonByTestId.first();
    }

    for (let index = 0; index < buttonCount; index++) {
        const candidate = dateButtonByTestId.nth(index);
        const text = await getLocatorText(candidate);

        if (
            (await candidate.isVisible().catch(() => false)) &&
            DELIVERY_DATE_PLACEHOLDER.test(text)
        ) {
            return candidate;
        }
    }

    for (let index = 0; index < buttonCount; index++) {
        const candidate = dateButtonByTestId.nth(index);
        if (await candidate.isVisible().catch(() => false)) {
            return candidate;
        }
    }

    return dateButtonByTestId.first();
}

async function waitForDeliveryDateButtonReady(button, timeout = 10000) {
    await expect(button, 'The delivery date button is not visible').toBeVisible({ timeout });
    await expect
        .poll(
            async () => {
                const [enabled, ariaDisabled, disabledAttribute, className] = await Promise.all([
                    button.isEnabled().catch(() => false),
                    button.getAttribute('aria-disabled').catch(() => null),
                    button.getAttribute('disabled').catch(() => null),
                    button.getAttribute('class').catch(() => ''),
                ]);

                const disabledByAttributes = String(ariaDisabled || '').toLowerCase() === 'true'
                    || disabledAttribute !== null
                    || String(className || '').includes('disabled');

                return Boolean(enabled && !disabledByAttributes);
            },
            {
                timeout,
                message: 'The delivery date button never became interactable.',
            }
        )
        .toBe(true);
}

function getDeliveryDateDialog(page) {
    return page
        .getByRole('dialog')
        .filter({ hasText: /¿?Cu[aá]ndo lo entregamos\??|Fecha de entrega/i })
        .first();
}

function getDeliveryDateOverlay(page) {
    return page
        .locator('.v-overlay__content:visible')
        .filter({ hasText: /hoy|today|ma[ñn]ana|tomorrow|otro d[ií]a|another day/i })
        .last();
}

async function getInlineDeliveryDateContainer(dateButton) {
    const inlineOptions = dateButton.locator('button').filter({ hasText: /hoy|ma[ñn]ana|otro d[ií]a/i });
    const optionCount = await inlineOptions.count().catch(() => 0);

    return optionCount > 0 ? dateButton : null;
}

async function selectEnabledDateOption(container) {
    const radioOptions = container.locator('input[type="radio"]');
    const radioCount = await radioOptions.count().catch(() => 0);

    if (radioCount > 0) {
        const preferredRadio = radioOptions.nth(Math.min(1, radioCount - 1));

        try {
            await preferredRadio.check({ force: true, timeout: 5000 });
            return radioCount > 1 ? 'Mañana' : 'Hoy';
        } catch (_) {
            try {
                await preferredRadio.click({ force: true, timeout: 5000 });
                return radioCount > 1 ? 'Mañana' : 'Hoy';
            } catch (_) {
                const selectionControl = preferredRadio
                    .locator('xpath=ancestor::*[contains(@class,"v-selection-control") or contains(@class,"v-list-item")][1]')
                    .first();

                if (await selectionControl.isVisible().catch(() => false)) {
                    await selectionControl.click({ force: true, timeout: 5000 });
                    return radioCount > 1 ? 'Mañana' : 'Hoy';
                }
            }
        }
    }

    const preferredButtonOption = container.locator('button').filter({ hasText: /ma[ñn]ana|otro d[ií]a/i }).first();
    if (
        (await preferredButtonOption.isVisible().catch(() => false)) &&
        (await preferredButtonOption.isEnabled().catch(() => false))
    ) {
        const preferredText = await getLocatorText(preferredButtonOption);
        await preferredButtonOption.click({ force: true, timeout: 5000 });
        return preferredText;
    }

    const exactPreferredOption = container.getByText(/^(Ma[ñn]ana|Otro d[ií]a)$/).first();
    if (await exactPreferredOption.isVisible().catch(() => false)) {
        const actionableAncestor = exactPreferredOption
            .locator('xpath=ancestor::*[self::button or @role="button" or contains(@class,"v-list-item") or contains(@class,"cursor-pointer")][1]')
            .first();
        const preferredText = await getLocatorText(exactPreferredOption);

        if (await actionableAncestor.isVisible().catch(() => false)) {
            await actionableAncestor.click({ force: true, timeout: 5000 });
        } else {
            await exactPreferredOption.click({ force: true, timeout: 5000 });
        }

        return preferredText;
    }

    const preferredTextOption = container.getByText(/ma[ñn]ana|otro d[ií]a/i).first();
    if (await preferredTextOption.isVisible().catch(() => false)) {
        const optionRow = preferredTextOption.locator('xpath=ancestor::*[contains(@class,"v-list-item") or contains(@class,"v-expansion-panel-title")][1]').first();
        const preferredText = await getLocatorText(preferredTextOption);

        if (await optionRow.isVisible().catch(() => false)) {
            await optionRow.click({ force: true, timeout: 5000 });
        } else {
            await preferredTextOption.click({ force: true, timeout: 5000 });
        }

        return preferredText;
    }

    const preferredOption = container.getByRole('button', { name: /ma[ñn]ana|otro d[ií]a/i }).first();
    if (
        (await preferredOption.isVisible().catch(() => false)) &&
        (await preferredOption.isEnabled().catch(() => false))
    ) {
        const preferredText = await getLocatorText(preferredOption);
        await preferredOption.click({ force: true, timeout: 5000 });
        return preferredText;
    }

    const dateOptions = container.locator('.v-expansion-panel-title, .v-list-item');
    const optionCount = await dateOptions.count();
    let fallbackText = null;

    for (let i = 0; i < optionCount; i++) {
        const option = dateOptions.nth(i);
        const text = await getLocatorText(option);

        if (!text || !(await option.isVisible().catch(() => false))) {
            continue;
        }

        const isDisabled = await option.evaluate((node) => {
            const element = node;
            return Boolean(
                element?.matches?.(':disabled') ||
                element?.getAttribute?.('aria-disabled') === 'true' ||
                element?.getAttribute?.('disabled') !== null ||
                element?.closest?.('.v-expansion-panel--disabled')
            );
        }).catch(() => false);

        if (isDisabled) {
            continue;
        }

        if (!fallbackText) {
            fallbackText = text;
        }
    }

    if (!fallbackText) {
        return null;
    }

    await container
        .locator('.v-expansion-panel-title, .v-list-item')
        .filter({ hasText: fallbackText })
        .first()
        .click({ force: true, timeout: 5000 });

    return fallbackText;
}

async function SelectDate(page, { maxAttempts = 4 } = {}) {
    const dateButton = await getDeliveryDateButton(page);
    const dateDialog = getDeliveryDateDialog(page);
    const attemptsLimit = Math.max(1, Number(maxAttempts) || 4);

    if (await hasAnySelectedDeliveryDate(page)) {
        return true;
    }

    for (let attempt = 0; attempt < attemptsLimit; attempt++) {
        let container = dateDialog;
        let isInlineSelector = false;

        const dialogVisible = await dateDialog.isVisible().catch(() => false);
        if (!dialogVisible) {
            if (!(await dateButton.isVisible().catch(() => false))) {
                await page.waitForTimeout(350);
                continue;
            }

            await waitForDeliveryDateButtonReady(dateButton, 5000);
            await dateButton.scrollIntoViewIfNeeded().catch(() => {});
            await dateButton.click({ timeout: 5000 }).catch(async () => {
                await dateButton.click({ force: true, timeout: 5000 }).catch(async () => {
                    await dateButton.press('Enter').catch(() => {});
                });
            });
            await dateDialog.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});

            if (!(await dateDialog.isVisible().catch(() => false))) {
                const dateOverlay = getDeliveryDateOverlay(page);
                if (await dateOverlay.isVisible().catch(() => false)) {
                    container = dateOverlay;
                    isInlineSelector = true;
                }

                if (!(await container.isVisible().catch(() => false))) {
                    const inlineContainer = await getInlineDeliveryDateContainer(dateButton);
                    if (!inlineContainer) {
                        await page.keyboard.press('Escape').catch(() => {});
                        await page.waitForTimeout(300);
                        continue;
                    }

                    container = inlineContainer;
                    isInlineSelector = true;
                }
            }
        }

        if (!(await container.isVisible().catch(() => false))) {
            await page.waitForTimeout(300);
            continue;
        }

        const selectedText = await selectEnabledDateOption(container);
        if (!selectedText) {
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(300);
            continue;
        }

        console.log('Selected day:', selectedText);

        if (!isInlineSelector && selectedText.toLowerCase().includes('otro')) {
            await page.waitForTimeout(400);
            const selectDay = container.locator('.v-avatar.v-theme--enviafloresTheme.bg-transparent.v-avatar--density-default.v-avatar--variant-flat.caption.cursor-pointer').first();
            if (await selectDay.isVisible().catch(() => false)) {
                await selectDay.click({ timeout: 5000 }).catch(() => {});
            }
        }

        let confirmationApplied = false;
        const confirmButton = container.getByRole('button', { name: /confirmar|aplicar|continuar|ver regalos/i }).first();
        if (await confirmButton.isVisible().catch(() => false)) {
            // En Firefox/WebKit el botón puede desmontarse o cambiar de estado durante el re-render del diálogo.
            // Evitamos fallar por esa transición y dejamos que el loop reintente si no se confirma.
            const confirmEnabled = await confirmButton.isEnabled().catch(() => false);
            if (confirmEnabled) {
                await confirmButton.click({ force: true, timeout: 5000 }).catch(() => {});
                confirmationApplied = true;
            } else {
                await page.waitForTimeout(250).catch(() => {});
                if (page.isClosed()) {
                    return false;
                }
                const retryEnabled = await confirmButton.isEnabled().catch(() => false);
                if (retryEnabled) {
                    await confirmButton.click({ force: true, timeout: 5000 }).catch(() => {});
                    confirmationApplied = true;
                } else {
                    console.log('⚠️ Delivery-date confirm button was not stable/enabled in this attempt, retrying flow.');
                }
            }
        }

        if (!isInlineSelector || confirmationApplied) {
            await dateDialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        }

        let updatedDateText = await getLocatorText(dateButton);
        if (Boolean(updatedDateText) && !DELIVERY_DATE_PLACEHOLDER.test(updatedDateText)) {
            return true;
        }

        if (await hasAnySelectedDeliveryDate(page)) {
            return true;
        }

        // Some variants apply the date immediately without explicit confirm UI.
        if (!confirmationApplied) {
            const checkedDateOption = container.locator('input[type="radio"]:checked').first();
            if (await checkedDateOption.isVisible().catch(() => false)) {
                return true;
            }
        }

        if (!isInlineSelector) {
            await expect
                .poll(async () => hasAnySelectedDeliveryDate(page), {
                    timeout: 4000,
                })
                .toBeTruthy()
                .catch(() => {});

            updatedDateText = await getLocatorText(dateButton);
            if (Boolean(updatedDateText) && !DELIVERY_DATE_PLACEHOLDER.test(updatedDateText)) {
                return true;
            }

            if (await hasAnySelectedDeliveryDate(page)) {
                return true;
            }
        }

        if (isInlineSelector) {
            const checkedInlineOption = container.locator('input[type="radio"]:checked').first();
            if (await checkedInlineOption.isVisible().catch(() => false)) {
                return true;
            }

            const selectedInlineOption = container.locator('button[disabled], button[aria-pressed="true"], button[aria-selected="true"]').filter({ hasText: /ma[ñn]ana|otro d[ií]a/i }).first();
            if (await selectedInlineOption.isVisible().catch(() => false)) {
                return true;
            }
        }

        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(250);
    }

    return false;
}

module.exports = {
    SelectDate
} // end module exports
