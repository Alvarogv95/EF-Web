const { expect } = require('@playwright/test');

async function SelectDate(page) {

    //Selector for the date modal
    const LocatorModalDate = page.locator(".v-card.v-theme--enviafloresTheme.v-card--density-default.rounded-lg.v-card--variant-flat");
    await expect(LocatorModalDate, "the container date is not visible").toBeVisible({ timeout: 5000 });
    await expect(LocatorModalDate, "the container date is to enabled").toBeEnabled({ timeout: 5000 });

    //If today's date is unavailable, tomorrow's date is selected.
    const dateOptions = page.locator(".v-expansion-panel-title__overlay");
    // Gives the page 400 milliseconds to receive the server's response and turn the buttons gray.    
    await page.waitForTimeout(400);
    let option;
    let text;
    for (let i = 0; i < await dateOptions.count(); i++) {
        option = dateOptions.nth(i);
        if (await option.isVisible() && await option.isEnabled()) {
            const textOption = page.locator(".v-expansion-panels.v-theme--enviafloresTheme.v-expansion-panels--variant-accordion .body-1-regular").nth(i);
            await expect(textOption).toBeVisible();
            text = await textOption.innerText();
            console.log('Selected day: ' + text);
            await option.click();
            break;
        }
    }

    //If you select the "another day" option, you will select the first available day on the calendar.
    if (text.includes("otro")) {
        await page.waitForTimeout(400);
        const SelectDay = page.locator(".v-avatar.v-theme--enviafloresTheme.bg-transparent.v-avatar--density-default.v-avatar--variant-flat.caption.cursor-pointer").first();
        await SelectDay.click();
    }

    // Confirm date only if needed
    const buttonConfirmar = page.locator(".v-col.v-col-12.pt-1 .v-btn__content").last();
    if (await buttonConfirmar.isVisible()) {
        await buttonConfirmar.click();
        console.info("The button confirm was clicked");
    }
} // end function

module.exports = {
    SelectDate
} // end module exports

