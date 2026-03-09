const { expect } = require('@playwright/test');
const { time } = require('node:console');

async function SelectSateCity(page) {

    await page.waitForLoadState('load');

    //Container validation
    const containerMain = page.locator(".v-container.v-container--fluid.v-locale--is-ltr.px-4.py-3.px-md-6");
    await expect(containerMain, "The container main is not Visible").toBeVisible({ timeout: 8000 });
    await expect(containerMain, "The container main is not Enabled").toBeEnabled({ timeout: 8000 });

    const containerState = page.locator(".v-field__input").first();
    await expect(containerState, "The container State is not Visible").toBeVisible({ timeout: 8000 });
    await expect(containerState, "The container State is not Enabled").toBeEnabled({ timeout: 8000 });

    const containerCity = page.locator(".v-field__input").last();
    await expect(containerCity, "The container City is not Visible").toBeVisible({ timeout: 8000 });
    await expect(containerCity, "The container City is not Enabled").toBeEnabled({ timeout: 8000 });

    //random state selection

    await containerState.click();
    const states = page.locator(".v-overlay-container .v-list-item:visible");
    await expect(states.first()).toBeVisible({ timeout: 8000 });
    const totalstates = await states.count();
    const staterandom = Math.floor(Math.random() * totalstates);
    await states.nth(staterandom).scrollIntoViewIfNeeded();
    await states.nth(staterandom).click();
    const textState = containerState.locator(".v-autocomplete__selection-text");
    console.log("The selected State is " + await textState.textContent());
    await expect (states.first()).toBeHidden({timeout:3000});

    //random city selection
    await containerCity.click();
    const city = page.locator(".v-overlay-container .v-list-item");
    await expect(city.first()).toBeVisible({ timeout: 8000 });
    const totalcity = await city.count();
    const cityrandom = Math.floor(Math.random() * totalcity);
    await city.nth(cityrandom).scrollIntoViewIfNeeded();
    await city.nth(cityrandom).click();
    const textCity = containerCity.locator(".v-autocomplete__selection-text");
    console.log("The selected City is " + await textCity.textContent());
    await expect (city.first()).toBeHidden({timeout:3000});
    

    // texto del estado seleccionado ".v-autocomplete__selection-text"

} // end function

module.exports = {
    SelectSateCity
} // end module exports