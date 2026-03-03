const { expect } = require('@playwright/test');

async function SelectDate(page) {
    
    //Selector for the date modal
    const LocatorModalDate = page.locator(".v-card.v-theme--enviafloresTheme.v-card--density-default.rounded-lg.v-card--variant-flat");
    await expect(LocatorModalDate, "the container date is not visible").toBeVisible({timeout: 5000});
    await expect(LocatorModalDate, "").toBeEnabled({timeout:5000});
    await LocatorModalDate.click();

    //If today's date is unavailable, tomorrow's date is selected.
    const dateOptions = page.locator(".v-expansion-panel-title__overlay");
    for(let i=0; i<2; i++){
        const option = dateOptions.nth(i);
        if(await option.isVisible() && await option.isEnabled()){
            const textOption = page.locator(".v-expansion-panels.v-theme--enviafloresTheme.v-expansion-panels--variant-accordion .body-1-regular").nth(i);
            await expect(textOsption).toBeVisible;
            const text = await textOption.innerText();
              console.log('Selected day: ' + text);
            await option.click();
            break;
        }
    }

    //confirm date
    const buttonConfirmar = page.locator(".v-col.v-col-12.pt-1 .v-btn__content")
    await expect(buttonConfirmar,"Button Confirm is not visible").toBeVisible({timeout: 5000})
    await expect(buttonConfirmar,"").toBeEnabled({timeout: 5000})
    buttonConfirmar.click();
    console.log("The button confirm was clicked")
}

module.exports = {
    SelectDate
} // end module exports