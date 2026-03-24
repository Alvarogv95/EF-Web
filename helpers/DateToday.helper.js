const { expect } = require('@playwright/test');
const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;

async function getDeliveryDateButton(page) {
    const dateButtonByTestId = page.getByTestId('btn-activator-delivery-block-select');
    const hasTestId = await dateButtonByTestId.count().catch(() => 0);

    return hasTestId
        ? dateButtonByTestId
        : page.getByRole('button', { name: /fecha de entrega/i });
}

function getDeliveryDateDialog(page) {
    return page
        .getByRole('dialog')
        .filter({ hasText: /¿Cuándo lo entregamos\?/i })
        .first();
}

async function selectEnabledDateOption(container) {
    const preferredOption = container.getByRole('button', { name: /ma[ñn]ana|otro d[ií]a/i }).first();
    if (
        (await preferredOption.isVisible().catch(() => false)) &&
        (await preferredOption.isEnabled().catch(() => false))
    ) {
        const preferredText = ((await preferredOption.textContent().catch(() => '')) || '').trim();
        await preferredOption.click({ force: true });
        return preferredText;
    }

    const dateOptions = container.locator('.v-expansion-panel-title, .v-list-item');
    const optionCount = await dateOptions.count();
    let fallbackText = null;

    for (let i = 0; i < optionCount; i++) {
        const option = dateOptions.nth(i);
        const text = (await option.textContent())?.trim();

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
        .click({ force: true });

    return fallbackText;
}

async function SelectDate(page) {
    const dateButton = await getDeliveryDateButton(page);
    const dateDialog = getDeliveryDateDialog(page);

    let container = dateDialog;
    if (!(await container.isVisible().catch(() => false))) {
        if (!(await dateButton.isVisible().catch(() => false))) {
            return false;
        }

        await expect(dateButton, 'The delivery date button is not visible').toBeVisible({ timeout: 10000 });
        await dateButton.click().catch(() => {});
        await dateDialog.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    }

    if (!(await dateDialog.isVisible().catch(() => false))) {
        return false;
    }

    const selectedText = await selectEnabledDateOption(dateDialog);
    if (!selectedText) {
        await page.keyboard.press('Escape').catch(() => {});
        return false;
    }

    console.log('Selected day:', selectedText);

    if (selectedText.toLowerCase().includes('otro')) {
        await page.waitForTimeout(400);
        const selectDay = dateDialog.locator('.v-avatar.v-theme--enviafloresTheme.bg-transparent.v-avatar--density-default.v-avatar--variant-flat.caption.cursor-pointer').first();
        if (await selectDay.isVisible().catch(() => false)) {
            await selectDay.click();
        }
    }

    const confirmButton = dateDialog.getByRole('button', { name: /confirmar|aplicar|continuar/i }).first();
    if (await confirmButton.isVisible().catch(() => false)) {
        await expect(confirmButton, 'The confirmation button is not enabled').toBeEnabled({ timeout: 5000 });
        await confirmButton.click({ force: true });
    }

    await dateDialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const updatedDateText = ((await dateButton.textContent().catch(() => '')) || '').trim();
    if (Boolean(updatedDateText) && !DELIVERY_DATE_PLACEHOLDER.test(updatedDateText)) {
        return true;
    }

    return !(await dateDialog.isVisible().catch(() => false));
}

module.exports = {
    SelectDate
} // end module exports
