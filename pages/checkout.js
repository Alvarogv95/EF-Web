import { Page, Locator, expect } from '@playwright/test';

// Reutilizable para cualquier flujo
// Encapsula TODA la lógica del checkout

class Checkout {
    constructor(page) {

        //Locators left side 
        this.page = page;
        this.titleCheckout = page.locator('.v-col.v-col-12.title-xs-semibold.md--title-l-semibold.text-black-primary') // text "Checkout"
        this.yourPhone = page.locator('.text-truncate.body-1-semibold.md--title-xs-semibold.text-black-primary')

    } // end constructor
} // end class 