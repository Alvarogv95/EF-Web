const { expect } = require('@playwright/test');
const { asyncWrapProviders } = require('node:async_hooks');

export class HomePage {
    constructor(page) {
        this.page = page;

        // Me falta determinar los mejores locators para mantenibilidad, estos son solo de prueba 
        this.stateInput = page.locator('xpath=(//*[normalize-space()="Estado *"]/following::input[@type="text"])[1]');
        this.cityInput = page.locator('xpath=(//*[normalize-space()="Ciudad *"]/following::input[@type="text"])[1]');
        this.optionDDState = page.locator('//div[contains(@class,"v-list-item-title") and text()="Nuevo León"]');
        this.optionDDCity = page.locator('//div[contains(@class,"v-list-item-title") and text()="Monterrey"]');
        this.viewGiftsButton = page.getByRole('button', { name: /Ver regalos/i });

        // Botón del banner app
        this.dismissAppBannerBtn = page.getByRole('button', { name: /Quizá después/i });
        //Modal de activar las notificaciones 
        this.modalActivarNotificaciones = page.getByText('Activa las notificaciones', { exact: false });
        this.dismissNotificationsBtn = page.getByRole('button', { name: 'Quizá después' });

        
    }

    async goto() {
        await this.page.goto('/', { waitUntil: 'domcontentloaded' });
        await this.dismissAppBannerIfPresent();
        //await expect(this.page.getByText('¿A dónde quieres enviar?')).toBeVisible();
        await this.stateInput.first().waitFor({ state: 'visible' });
        await this.page.waitForLoadState('networkidle');
        await expect(this.stateInput.first()).toBeEnabled({ timeout: 15000 });
        await this.stateInput.first().click();
        
    }

    async dismissAppBannerIfPresent() {
        // Si aparece, lo cerramos; si no, no pasa nada.
        if (await this.dismissAppBannerBtn.first().isVisible().catch(() => false)) {
            await this.dismissAppBannerBtn.first().click().catch(() => { });
        }
    }

    async dismissNotificationsIfPresent() {
       // Si aparece, lo cerramos; si no, no pasa nada.
        if (await this.notificationsModalTitle.count() > 0) {
        await this.dismissNotificationsBtn.first().click();
  }
}


async selectEstado(nombreEstado) {
  await this.page.keyboard.press('Escape');
  await expect(this.stateInput.first()).toBeEnabled({ timeout: 15000 });
  await this.stateInput.first().click();

  const overlay = this.page.locator('.v-overlay__content:visible').last();
  await expect(overlay).toBeVisible({ timeout: 15000 });

  
  const option = overlay
    .locator('.v-list-item-title')
    .filter({ hasText: nombreEstado })
    .first();

  await expect(option).toBeVisible({ timeout: 15000 });
  await option.scrollIntoViewIfNeeded();

  try {
    await option.click({ trial: true });
    await option.click({ timeout: 15000 });
  } catch (e) {
    const box = await option.boundingBox();
    if (!box) throw e;
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
}

async selectCiudad(nombreCiudad) {
  await expect(this.cityInput.first()).toBeEnabled({ timeout: 15000 });
  await this.cityInput.first().click();

  const overlay = this.page.locator('.v-overlay__content:visible').last();
  await expect(overlay).toBeVisible({ timeout: 15000 });

  const option = overlay
    .locator('.v-list-item-title')
    .filter({ hasText: nombreCiudad })
    .first();

  await expect(option).toBeVisible({ timeout: 15000 });
  await option.scrollIntoViewIfNeeded();

  try {
    await option.click({ trial: true });
    await option.click({ timeout: 15000 });
  } catch (e) {
    
    const box = await option.boundingBox();
    if (!box) throw e;
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
}

async selectLocation(state, city) {
        await this.dismissAppBannerIfPresent();

        await this.selectEstado(state);
        await this.selectCiudad(city);
        
    
    }

  async clickViewGifts() {
    await this.page.getByRole('button', { name: 'Ver regalos' }).click();
  }



  
}

module.exports = { HomePage };