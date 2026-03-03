const { expect } = require('@playwright/test');

async function SelectDate(page) {
    
    //Selector for the date modal
    const LocatorModalDate = page.locator(".v-card.v-theme--enviafloresTheme.v-card--density-default.rounded-lg.v-card--variant-flat");
    await expect(containerDate, "the container date is not visible").toBeVisible({timeout: 5000});
    await expect(containerDate, "").toBeEnabled({timeout:5000});
    await containerDate.click();

    //If today's date is unavailable, tomorrow's date is selected.
    const dateOptions = page.locator(".v-expansion-panel-title__overlay");
    for(let i=0; i<2; i++){
        const option = dateOptions.nth(i);
        if(await option.isVisible() && await option.toBeVisible()){
            console.log("Selected day");
            await option.click();
            break;
        }
    }

    //confirm date
    const buttonConfirmar = page.locator(".v-col.v-col-12.pt-1 .v-btn__content")
    await expect(buttonConfirmar,"").toBeVisible({timeout: 5000})
    await expect(buttonConfirmar,"").toBeEnabled({timeout: 5000})
    console.log("The button confirm was clicked")
}

module.exports = {
    addDateToday
} // end module exports