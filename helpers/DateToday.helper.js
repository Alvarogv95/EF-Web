const { expect } = require('@playwright/test');

async function SelectDate(page) {
    const dateButton = page.getByRole('button', { name: /fecha de entrega/i });
    if (!(await dateButton.isVisible().catch(() => false))) {
        return false;
    }

    await expect(dateButton, 'The delivery date button is not visible').toBeVisible({ timeout: 10000 });
    await dateButton.click().catch(() => {});

    const overlay = page.locator('.v-overlay__content:visible').last();
    const overlayVisible = await overlay.isVisible({ timeout: 2000 }).catch(() => false);
    if (!overlayVisible) {
        return false;
    }

    const dateOptions = overlay.locator('.v-expansion-panel-title, .v-list-item, button');
    const optionCount = await dateOptions.count();
    let selected = false;

    for (let i = 0; i < optionCount; i++) {
        const option = dateOptions.nth(i);
        const text = (await option.textContent())?.trim();

        if (!text) {
            continue;
        }

        if (await option.isVisible().catch(() => false)) {
            await option.click().catch(() => {});
            console.log('Selected day:', text);
            selected = true;
            break;
        }
    }

    if (!selected) {
        await page.keyboard.press('Escape').catch(() => {});
        return false;
    }

    const selectedText = (await dateOptions
        .filter({ hasText: /./ })
        .first()
        .textContent()
        .catch(() => '')) || '';

    if (selectedText.toLowerCase().includes('otro')) {
        await page.waitForTimeout(400);
        const selectDay = page.locator('.v-avatar.v-theme--enviafloresTheme.bg-transparent.v-avatar--density-default.v-avatar--variant-flat.caption.cursor-pointer').first();
        if (await selectDay.isVisible().catch(() => false)) {
            await selectDay.click();
        }
    }

    const confirmButton = overlay.getByRole('button', { name: /confirmar|aplicar|continuar/i }).first();
    if (await confirmButton.isVisible().catch(() => false)) {
        await expect(confirmButton, 'The confirmation button is not enabled').toBeEnabled({ timeout: 5000 });
        await confirmButton.click();
    }

    return true;
}

module.exports = {
    SelectDate
} // end module exports
