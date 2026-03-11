const { expect } = require('@playwright/test');

class HomePage {
  constructor(page) {
    this.page = page;

    //Temporalmente con xphats jeje 
    this.stateInput = page.locator('xpath=(//*[normalize-space()="Estado *"]/following::input[@type="text"])[1]');
    this.cityInput = page.locator('xpath=(//*[normalize-space()="Ciudad *"]/following::input[@type="text"])[1]');

    this.viewGiftsButton = page.getByRole('button', { name: /Ver regalos/i });
    this.appBannerDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Modal notificaciones (si aparece)
    this.notificationsModal = page.getByText('Activa las notificaciones', { exact: false });
    this.notificationsDismissBtn = page.getByRole('button', { name: /Quizá después/i });

    // Delivery date
    this.deliverDate = page.locator('.text-ellipsis.text-black-primary') // text content
    this.today = page.getByText(/Hoy|Today/)
    this.tomorrow = page.getByText(/Mañana|Tomorrow/)
    this.anotherDay = page.getByText(/Otro día|Another day/)

  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await expect(this.stateInput.first()).toBeVisible({ timeout: 15000 });
    await expect(this.stateInput.first()).toBeEnabled({ timeout: 15000 });
  }

  async dismissAppBannerIfPresent() {
    const btn = this.appBannerDismissBtn.first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => { });
    }
  }

  async dismissNotificationsIfPresent() {
    if (await this.notificationsModal.isVisible().catch(() => false)) {
      await this.notificationsDismissBtn.first().click().catch(() => { });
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

    // Opcional: esperar a que el overlay se cierre antes de seguir
    await expect(overlay).toBeHidden({ timeout: 15000 }).catch(() => { });
  }

  async selectCiudad(nombreCiudad) {
    await this.page.keyboard.press('Escape');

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

    await expect(overlay).toBeHidden({ timeout: 15000 }).catch(() => { });
  }

  async selectLocation(state, city) {
    await this.dismissAppBannerIfPresent();
    await this.dismissNotificationsIfPresent();

    await this.selectEstado(state);
    await this.selectCiudad(city);
  }

  async selectToday(){
    await expect(this.deliverDate, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.deliverDate.click()

    await expect(this.today, 'The option "Today" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.today.click()
    this.selectedDate = await this.today.textContent()
    console.log('Date selected in home "Today"', this.selectedDate)
  }

  async selectTomorrow(){
    await expect(this.deliverDate, 'The container "Delivery date" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.deliverDate.click()
    
    await expect(this.tomorrow, 'The option "Tomorrow" is not enabled').toBeEnabled({ timeout: 5000 })
    await this.tomorrow.click()
    this.selectedDate = await this.tomorrow.textContent()
    console.log('Date selected in home "Tomorrow"', this.selectedDate)
  }

  async clickViewGifts() {
    await this.viewGiftsButton.click();
  }
}

module.exports = { HomePage };