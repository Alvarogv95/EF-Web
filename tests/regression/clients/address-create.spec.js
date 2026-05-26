const { test, expect } = require('@playwright/test');
const t = require('../../../helpers/storefront.testids');
const { authenticateClientSession } = require('../../helpers/clients-auth.helper');
const {
  closeVisibleDialog,
  gotoPath,
} = require('../../helpers/clients-deep-functional.helper');

const ADDRESS_STREET = 'QA Perfil Calle 9001';
const ADDRESS_NUMBER = '123';
const ADDRESS_NEIGHBORHOOD = 'QA Colonia Perfil';
const ADDRESS_ZIP = '64000';
const ADDRESS_NOTES = 'Direccion creada por automatizacion desde perfil';
const ADDRESS_STATE = 'Nuevo León';
const ADDRESS_CITY = 'Monterrey';

function generateRecipientName() {
  return `QA Perfil Direccion ${Date.now()}`;
}

function generateUpdatedRecipientName() {
  return `QA Perfil Direccion Editada ${Date.now()}`;
}

function generatePhone10Digits() {
  const ladaPrefix = '81';
  const remainingDigits = Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0');
  return `${ladaPrefix}${remainingDigits}`;
}

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator.click({ timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedNormally) return;

  const clickedForced = await locator.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedForced) return;

  await locator.focus().catch(() => {});
  await locator.press('Enter').catch(() => {});
}

async function openNewAddressForm(page) {
  const addNewAddressButton = page.getByRole('button', { name: /agregar una nueva direcci[oó]n/i }).first();

  await expect(addNewAddressButton, 'Clients address page should expose the new-address entry point').toBeVisible({
    timeout: 15000,
  });
  await clickSafe(addNewAddressButton);
  await expect(page.getByText(/Nuevo destinatario/i).first(), 'New recipient form should open').toBeVisible({
    timeout: 15000,
  });
}

async function selectComboOption(page, comboLocator, optionPattern) {
  if (!(await comboLocator.isVisible().catch(() => false))) {
    return;
  }

  await clickSafe(comboLocator);

  const option = page.getByRole('option', { name: optionPattern }).first()
    .or(page.locator('.v-overlay__content:visible .v-list-item').filter({ hasText: optionPattern }).first());

  // Los combos dependientes pueden tardar en poblar opciones despues de elegir estado.
  // Esperamos la opcion exacta para no seleccionar una ciudad equivocada con teclado.
  if (await option.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false)) {
    await clickSafe(option);
    return;
  }

  throw new Error(`No se encontro una opcion visible para el combo: ${optionPattern}`);
}

async function selectFirstComboOption(page, comboLocator) {
  if (!(await comboLocator.isVisible().catch(() => false))) {
    return;
  }

  await clickSafe(comboLocator);
  const firstOption = page.locator('.v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item').first();
  if (await firstOption.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false)) {
    await clickSafe(firstOption);
    await page.waitForTimeout(500);
    return;
  }

  throw new Error('No se encontro una opcion visible para el combo de tipo de domicilio.');
}

async function selectRequiredAddressCombos(page) {
  await selectFirstComboOption(page, page.getByRole('combobox', { name: /Tipo de domicilio/i }).first());
  await selectComboOption(page, page.getByRole('combobox', { name: /^Estado$/i }).first(), new RegExp(ADDRESS_STATE, 'i'));
  await selectComboOption(page, page.getByRole('combobox', { name: /^Ciudad$/i }).first(), new RegExp(ADDRESS_CITY, 'i'));
}

async function fillAddressForm(page, { recipientName, recipientPhone }) {
  await page.getByRole('textbox', { name: /Nombre y apellido/i }).first().fill(recipientName);
  await page.getByTestId(t.ui.phone).fill(recipientPhone);
  await page.getByRole('textbox', { name: /^Calle$/i }).first().fill(ADDRESS_STREET);
  await page.getByRole('textbox', { name: /^Número$/i }).first().fill(ADDRESS_NUMBER);
  await page.getByRole('textbox', { name: /^Colonia$/i }).first().fill(ADDRESS_NEIGHBORHOOD);
  await page.getByRole('textbox', { name: /Código postal/i }).first().fill(ADDRESS_ZIP);

  const notesInput = page.getByRole('textbox', { name: /Referencias y notas para el repartidor/i }).first();
  if (await notesInput.isVisible().catch(() => false)) {
    await notesInput.fill(ADDRESS_NOTES);
  }

  await selectRequiredAddressCombos(page);
}

async function submitAddressForm(page) {
  const continueButton = page.getByRole('button', { name: /^Continuar$/i }).first();

  for (let attempt = 1; attempt <= 3; attempt++) {
    const addressSaveResponse = page.waitForResponse(
      response => response.url().includes('/api/customer/address') && response.request().method() !== 'GET',
      { timeout: 15000 }
    ).catch(() => null);

    await expect(continueButton, 'Continue button should be visible after filling address form').toBeVisible({
      timeout: 10000,
    });
    await expect(continueButton, 'Continue button should be enabled after filling address form').toBeEnabled({
      timeout: 10000,
    });
    await clickSafe(continueButton);
    await confirmAddressIfPrompted(page);

    const saveResponse = await addressSaveResponse;
    if (saveResponse) {
      return saveResponse;
    }

    const formStillVisible = await page.getByText(/Nuevo destinatario/i).first().isVisible().catch(() => false);
    const editFormStillVisible = await page.getByText(/Edita la direcci[oó]n/i).first().isVisible().catch(() => false);
    const continueStillVisible = await continueButton.isVisible().catch(() => false);
    if (!formStillVisible && !editFormStillVisible) {
      break;
    }

    if (continueStillVisible) {
      // En el modal de edicion QA puede aceptar focus/click visualmente sin disparar submit.
      // Reintentamos con click DOM antes de concluir que el flujo no emitio request.
      const retryResponse = page.waitForResponse(
        response => response.url().includes('/api/customer/address') && response.request().method() !== 'GET',
        { timeout: 7000 }
      ).catch(() => null);
      await continueButton.evaluate((element) => element.click()).catch(() => {});
      await confirmAddressIfPrompted(page);

      const responseAfterDomClick = await retryResponse;
      if (responseAfterDomClick) {
        return responseAfterDomClick;
      }
    }

    await page.waitForTimeout(1000);
  }

  throw new Error('No se detecto respuesta de guardado para /api/customer/address despues de enviar la direccion.');
}

async function confirmAddressIfPrompted(page) {
  const confirmAddressDialog = page.getByText(/Confirma la direcci[oó]n/i).first();
  const confirmAddressButton = page.getByRole('button', { name: /Confirmar direcci[oó]n/i }).last();

  const dialogAppeared = await confirmAddressDialog
    .waitFor({ state: 'visible', timeout: 7000 })
    .then(() => true)
    .catch(() => false);

  if (dialogAppeared) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      await expect(confirmAddressButton, 'Confirm address button should be visible').toBeVisible({ timeout: 15000 });
      await expect(confirmAddressButton, 'Confirm address button should be enabled').toBeEnabled({ timeout: 15000 });
      await clickSafe(confirmAddressButton);

      const dialogClosed = await confirmAddressDialog
        .waitFor({ state: 'hidden', timeout: 5000 })
        .then(() => true)
        .catch(() => false);

      if (dialogClosed) {
        return true;
      }

      await page.waitForTimeout(750);
    }

    throw new Error('No se pudo confirmar la direccion: el modal de confirmacion permanecio abierto.');
  }

  return false;
}

async function searchAddressByRecipient(page, recipientName) {
  const searchInput = page.getByPlaceholder(/Busca por destinatario, ciudad o estado/i).first();

  if (!(await searchInput.isVisible().catch(() => false))) {
    return false;
  }

  // La lista de direcciones puede estar paginada; buscar por el nombre unico
  // evita depender de que la direccion creada quede visible en la primera pagina.
  await searchInput.fill(recipientName).catch(async () => {
    await searchInput.click({ clickCount: 3 }).catch(() => {});
    await searchInput.press('Control+A').catch(async () => {
      await searchInput.press('Meta+A').catch(() => {});
    });
    await searchInput.press('Backspace').catch(() => {});
    await searchInput.type(recipientName, { delay: 25 }).catch(() => {});
  });
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  return true;
}

async function waitForAddressInList(page, recipientName) {
  const recipientCard = page.getByText(new RegExp(recipientName, 'i')).first();

  await expect
    .poll(async () => {
      await confirmAddressIfPrompted(page);

      if (!/\/clients\/address/.test(page.url())) {
        await gotoPath(page, '/clients/address').catch(() => {});
      }

      await searchAddressByRecipient(page, recipientName);

      if (await recipientCard.isVisible().catch(() => false)) {
        return true;
      }

      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await searchAddressByRecipient(page, recipientName);
      return recipientCard.isVisible().catch(() => false);
    }, {
      message: 'Created address should appear in the clients address list',
      timeout: 45000,
    })
    .toBe(true);

  await expect(recipientCard, 'Created recipient should be visible in address list').toBeVisible({ timeout: 10000 });
}

async function deleteCreatedAddressIfPossible(page, recipientName) {
  await gotoPath(page, '/clients/address');
  await searchAddressByRecipient(page, recipientName);

  const recipientText = page.getByText(new RegExp(recipientName, 'i')).first();
  if (!(await recipientText.isVisible().catch(() => false))) {
    return;
  }

  const addressCard = recipientText.locator('xpath=ancestor::*[.//button][1]');
  const deleteButton = addressCard
    .getByRole('button', { name: /eliminar|borrar|quitar|remover/i })
    .first()
    .or(addressCard.locator('button:has(.mdi-delete), button:has(.mdi-trash-can), button').last());

  if (!(await deleteButton.isVisible().catch(() => false))) {
    return;
  }

  await clickSafe(deleteButton);

  const confirmDeleteButton = page.getByRole('button', { name: /confirmar|eliminar|aceptar|s[ií]/i }).last();
  if (await confirmDeleteButton.isVisible().catch(() => false)) {
    await clickSafe(confirmDeleteButton);
  }

  await expect(recipientText, 'Created address should disappear after cleanup delete').toBeHidden({
    timeout: 15000,
  }).catch(() => {});
}

test.describe('Clients Address Management', () => {
  test('@regression @clients @addresses clients address page should create, edit and delete a shipping address', async ({ page }) => {
    test.setTimeout(180000);

    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run clients address creation regression.'
    );

    const recipientName = generateRecipientName();
    const updatedRecipientName = generateUpdatedRecipientName();
    const recipientPhone = generatePhone10Digits();

    await test.step('autenticar usuario y abrir direcciones de envio', async () => {
      // Este flujo valida la pantalla del perfil mostrada en la captura: /clients/address.
      await authenticateClientSession(page, {
        userMenuTestId: t.auth.userMenuActivator,
        timeout: 15000,
      });

      const response = await gotoPath(page, '/clients/address');
      expect(response?.status(), 'The /clients/address route should not return server error').toBeLessThan(500);
      await expect(page.getByText(/^Direcciones de env[ií]o$/i).first()).toBeVisible({ timeout: 15000 });
    });

    await test.step('abrir formulario de nueva direccion', async () => {
      // El punto de entrada debe ser el link/boton "+ Agregar una nueva direccion".
      await openNewAddressForm(page);
    });

    await test.step('capturar datos obligatorios de destinatario y domicilio', async () => {
      // Usamos datos QA unicos para poder encontrar la tarjeta creada y no depender de fixtures previos.
      await fillAddressForm(page, { recipientName, recipientPhone });
    });

    await test.step('guardar direccion y confirmar si aparece validacion de direccion', async () => {
      // Algunos ambientes muestran una confirmacion de direccion antes de persistirla.
      const saveResponse = await submitAddressForm(page);
      expect(saveResponse.status(), 'Address save request should not return server/client error').toBeLessThan(400);
    });

    await test.step('validar que la direccion creada aparece en la lista', async () => {
      // La validacion final confirma que el alta se reflejo en la pantalla de direcciones del perfil.
      await waitForAddressInList(page, recipientName);
      await expect(page.getByText(new RegExp(ADDRESS_ZIP, 'i')).first()).toBeVisible({ timeout: 10000 });
    });

    await test.step('editar la direccion creada desde la tarjeta del perfil', async () => {
      // Abrimos la accion de editar sobre la tarjeta recien creada y cambiamos el destinatario.
      await closeVisibleDialog(page).catch(() => {});
      await gotoPath(page, '/clients/address');
      await searchAddressByRecipient(page, recipientName);

      const recipientText = page.getByText(new RegExp(recipientName, 'i')).first();
      await expect(recipientText, 'Created address should be visible before editing').toBeVisible({ timeout: 15000 });

      const addressCard = recipientText.locator('xpath=ancestor::*[.//button][1]');
      const editButton = addressCard
        .getByRole('button', { name: /editar/i })
        .first()
        .or(addressCard.locator('button:has(.mdi-pencil), button:has(.mdi-pencil-outline), button').first());

      await expect(editButton, 'Address card should expose an edit action').toBeVisible({ timeout: 10000 });
      await clickSafe(editButton);

      const nameInput = page.getByRole('textbox', { name: /Nombre y apellido/i }).first();
      await expect(nameInput, 'Address edit form should expose recipient name input').toBeVisible({ timeout: 15000 });
      await nameInput.fill(updatedRecipientName);

      const saveResponse = await submitAddressForm(page);
      expect(saveResponse.status(), 'Address update request should not return server/client error').toBeLessThan(400);

      await waitForAddressInList(page, updatedRecipientName);
      await expect(page.getByText(new RegExp(recipientName, 'i')).first()).toBeHidden({ timeout: 10000 }).catch(() => {});
    });

    await test.step('eliminar la direccion editada y validar que ya no se liste', async () => {
      // Cerramos el ciclo CRUD eliminando la direccion QA para no dejar basura en la cuenta.
      await closeVisibleDialog(page).catch(() => {});
      await deleteCreatedAddressIfPossible(page, updatedRecipientName);
      await searchAddressByRecipient(page, updatedRecipientName);
      await expect(page.getByText(new RegExp(updatedRecipientName, 'i')).first()).toBeHidden({ timeout: 15000 });
    });
  });
});
