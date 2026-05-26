const { test, expect } = require('@playwright/test');
const t = require('../../../helpers/storefront.testids');
const { authenticateClientSession } = require('../../helpers/clients-auth.helper');
const {
  closeVisibleDialog,
  gotoPath,
} = require('../../helpers/clients-deep-functional.helper');

function buildReminderName() {
  return `QA Recordatorio ${Date.now()}`;
}

function buildUpdatedReminderName() {
  return `QA Recordatorio Editado ${Date.now()}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

async function openNewReminderForm(page) {
  const addReminderButton = page.getByRole('button', { name: /agregar una nueva fecha|nuevo|new/i }).first();
  await expect(addReminderButton, 'Reminders page should expose the new-reminder entry point').toBeVisible({
    timeout: 15000,
  });
  await clickSafe(addReminderButton);

  const dialog = page.getByRole('dialog').first();
  await expect(dialog, 'New reminder dialog should open').toBeVisible({ timeout: 15000 });
  return dialog;
}

async function selectComboByIndex(page, dialog, index, { optionPattern = null } = {}) {
  const combo = dialog.locator('input').nth(index + 1);

  await expect(combo, `Reminder combo input at index ${index} should be visible`).toBeVisible({ timeout: 10000 });

  for (let attempt = 0; attempt < 3; attempt++) {
    await combo.click({ timeout: 3000 }).catch(async () => {
      await combo.click({ force: true, timeout: 3000 });
    });
    await combo.focus().catch(() => {});

    const allOptions = page.locator('.v-overlay__content:visible [role="option"], .v-overlay__content:visible .v-list-item');
    await expect
      .poll(async () => allOptions.count(), {
        timeout: 5000,
        message: `Reminder combo at index ${index} should render selectable options`,
      })
      .toBeGreaterThan(0)
      .catch(() => {});

    const option = optionPattern
      ? allOptions.filter({ hasText: optionPattern }).first()
      : allOptions.nth(attempt);

    if (await option.isVisible().catch(() => false)) {
      await option.evaluate((element) => element.click()).catch(async () => {
        await option.click({ force: true, timeout: 3000 }).catch(() => {});
      });
    } else {
      await page.keyboard.press('ArrowDown').catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
    }
    await page.waitForTimeout(300);

    const value = ((await combo.inputValue().catch(() => '')) || '').trim();
    if (value) {
      return;
    }
  }
}

async function fillReminderForm(page, dialog, reminderName) {
  const titleInput = dialog.getByRole('textbox', { name: /t[ií]tulo|titulo/i }).first()
    .or(dialog.getByPlaceholder(/t[ií]tulo|titulo/i).first())
    .or(dialog.getByRole('textbox').first());

  await expect(titleInput, 'Reminder form should expose title input').toBeVisible({ timeout: 10000 });
  await titleInput.fill(reminderName);

  await selectComboByIndex(page, dialog, 0, { optionPattern: /cumplea[nñ]os/i });
  await selectComboByIndex(page, dialog, 1, { optionPattern: /amig|mam|pap|pareja|herman|otro/i });
  await selectComboByIndex(page, dialog, 2, { optionPattern: /enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre/i });
  await selectComboByIndex(page, dialog, 3, { optionPattern: /^01$|^1$/ });
}

async function submitReminderForm(page, dialog) {
  const submitButton = dialog.getByRole('button', { name: /guardar|agregar|crear|continuar|confirmar/i }).last();
  await expect(submitButton, 'Reminder form should expose a submit button').toBeVisible({ timeout: 10000 });
  await expect(submitButton, 'Reminder submit button should be enabled after filling required data').toBeEnabled({
    timeout: 10000,
  });

  const createResponsePromise = page.waitForResponse(
    response => /reminder|reminders|customer\/dates|important-dates/i.test(response.url())
      && ['POST', 'PUT'].includes(response.request().method()),
    { timeout: 20000 }
  ).catch(() => null);

  await clickSafe(submitButton);
  const response = await createResponsePromise;

  if (!response) {
    throw new Error('No se detecto respuesta de guardado para /api/reminder despues de enviar el recordatorio.');
  }

  expect(response.status(), 'Reminder create/update request should not return server/client error').toBeLessThan(400);
}

async function getReminderFromApi(page, reminderName) {
  const apiResult = await page.evaluate(async (title) => {
    const response = await fetch('/api/reminder', {
      headers: {
        'cache-control': 'no-cache',
      },
    });
    const body = await response.json().catch(() => null);
    const items = Array.isArray(body?.items) ? body.items : [];

    return {
      count: body?.count ?? items.length,
      item: items.find((reminder) => reminder?.title === title) || null,
      ok: response.ok,
      status: response.status,
    };
  }, reminderName);

  expect(apiResult.status, 'Reminder list API should not return server error').toBeLessThan(500);
  return apiResult.item;
}

async function waitForReminderPersisted(page, reminderName) {
  let reminderFromApi = null;

  await expect
    .poll(async () => {
      reminderFromApi = await getReminderFromApi(page, reminderName);
      return Boolean(reminderFromApi);
    }, {
      message: 'Created reminder should be returned by the reminders API',
      timeout: 45000,
    })
    .toBe(true);

  return reminderFromApi;
}

async function tryFindReminderInVisibleList(page, reminderName) {
  const reminderText = page.getByText(new RegExp(escapeRegExp(reminderName), 'i')).first();
  const findVisibleReminderAcrossPages = async () => {
    const visitedPages = new Set();
    const clickLastVisiblePageNumber = async () => {
      const pageNumberControls = page
        .locator('[aria-label*="página" i], [aria-label*="pagina" i], .v-pagination__item')
        .filter({ hasText: /^\d+$/ });
      const count = await pageNumberControls.count().catch(() => 0);
      let highestNumber = 0;
      let highestControl = null;

      for (let index = 0; index < count; index++) {
        const control = pageNumberControls.nth(index);
        const text = ((await control.textContent({ timeout: 500 }).catch(() => '')) || '').trim();
        const number = Number.parseInt(text, 10);
        if (number > highestNumber) {
          highestNumber = number;
          highestControl = control;
        }
      }

      if (highestControl && highestNumber > 1) {
        await clickSafe(highestControl);
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(500);
      }
    };

    // Los recordatorios nuevos suelen quedar al final de la paginacion acumulada de la cuenta QA.
    await clickLastVisiblePageNumber().catch(() => {});

    for (let attempt = 0; attempt < 40; attempt++) {
      if (await reminderText.isVisible().catch(() => false)) {
        return true;
      }

      const currentPage = ((await page
        .locator('[aria-current="page"], [aria-label*="Página actual"], [aria-label*="pagina actual"]')
        .first()
        .textContent({ timeout: 1000 })
        .catch(() => '')) || '').trim();

      if (currentPage) {
        visitedPages.add(currentPage);
      }

      const nextPageButton = page.getByRole('button', { name: /p[aá]gina siguiente/i }).first();
      const nextDisabled = await nextPageButton.isDisabled().catch(() => true);

      if (nextDisabled) {
        break;
      }

      await clickSafe(nextPageButton);
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);

      const newPage = ((await page
        .locator('[aria-current="page"], [aria-label*="Página actual"], [aria-label*="pagina actual"]')
        .first()
        .textContent({ timeout: 1000 })
        .catch(() => '')) || '').trim();

      if (newPage && visitedPages.has(newPage)) {
        break;
      }
    }

    return reminderText.isVisible().catch(() => false);
  };

  await gotoPath(page, '/clients/reminders').catch(() => {});
  // La cuenta QA acumula recordatorios y la lista esta paginada.
  // Recorremos las paginas como validacion visual de apoyo, sin hacer fragil el alta.
  return findVisibleReminderAcrossPages();
}

async function clickReminderCardActionByTitle(page, reminderName, action) {
  const clicked = await page.evaluate(({ title, actionName }) => {
    const isVisible = (element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };

    const titleNode = [...document.querySelectorAll('body *')]
      .find((element) => element.children.length === 0 && (element.textContent || '').trim() === title);

    if (!titleNode) {
      return false;
    }

    let current = titleNode;
    while (current && current !== document.body) {
      const buttons = [...current.querySelectorAll('button')].filter(isVisible);
      const sendGiftIndex = buttons.findIndex((button) => /enviar un regalo/i.test(button.innerText || button.textContent || ''));
      const actionButtons = sendGiftIndex >= 0
        ? buttons.filter((_, index) => index !== sendGiftIndex)
        : buttons;

      if (actionButtons.length >= 2) {
        const target = actionName === 'delete'
          ? actionButtons[actionButtons.length - 1]
          : actionButtons[0];
        target.click();
        return true;
      }

      current = current.parentElement;
    }

    return false;
  }, {
    title: reminderName,
    actionName: action,
  });

  return clicked;
}

async function deleteCreatedReminderIfPossible(page, reminderName) {
  await gotoPath(page, '/clients/reminders');
  await tryFindReminderInVisibleList(page, reminderName).catch(() => {});

  const reminderText = page.getByText(new RegExp(escapeRegExp(reminderName), 'i')).first();
  if (!(await reminderText.isVisible().catch(() => false))) {
    return;
  }

  const deleteClicked = await clickReminderCardActionByTitle(page, reminderName, 'delete');
  if (!deleteClicked) {
    return;
  }

  const confirmDeleteButton = page.getByRole('button', { name: /confirmar|eliminar|aceptar|s[ií]/i }).last();
  if (await confirmDeleteButton.isVisible().catch(() => false)) {
    await clickSafe(confirmDeleteButton);
  }

  await expect(reminderText, 'Created reminder should disappear after cleanup delete').toBeHidden({
    timeout: 15000,
  }).catch(() => {});
}

test.describe('Clients Reminders Management', () => {
  test('@regression @clients @reminders clients reminders page should create, edit and delete a reminder', async ({ page }) => {
    test.setTimeout(180000);

    test.skip(
      !process.env.EF_USER || !process.env.EF_PASS,
      'Set EF_USER and EF_PASS to run clients reminder creation regression.'
    );

    const reminderName = buildReminderName();
    const updatedReminderName = buildUpdatedReminderName();
    await test.step('autenticar usuario y abrir recordatorios', async () => {
      // Este flujo valida la pantalla del perfil mostrada en la captura: /clients/reminders.
      await authenticateClientSession(page, {
        userMenuTestId: t.auth.userMenuActivator,
        timeout: 15000,
      });

      const response = await gotoPath(page, '/clients/reminders');
      expect(response?.status(), 'The /clients/reminders route should not return server error').toBeLessThan(500);
      await expect(page.getByText(/^Recordatorios$/i).first()).toBeVisible({ timeout: 15000 });
    });

    let dialog;

    await test.step('abrir formulario de nuevo recordatorio', async () => {
      // El punto de entrada debe ser el CTA "+ Agregar una nueva fecha".
      dialog = await openNewReminderForm(page);
    });

    await test.step('capturar datos obligatorios del recordatorio', async () => {
      // Usamos nombre y fecha QA unicos para encontrar el recordatorio creado sin depender de datos previos.
      await fillReminderForm(page, dialog, reminderName);
    });

    await test.step('guardar recordatorio', async () => {
      // Guardamos el recordatorio y validamos que la peticion de alta no responda con error de servidor.
      await submitReminderForm(page, dialog);
      await closeVisibleDialog(page).catch(() => {});
    });

    await test.step('validar que el recordatorio creado aparece en la lista', async () => {
      // La validacion final confirma que el alta quedo persistida en la fuente que alimenta la lista.
      await waitForReminderPersisted(page, reminderName);
      await tryFindReminderInVisibleList(page, reminderName).catch(() => {});
    });

    await test.step('editar el recordatorio creado desde la tarjeta visible', async () => {
      // Abrimos la accion de editar y cambiamos el titulo para cubrir el update del recordatorio.
      await gotoPath(page, '/clients/reminders');
      await tryFindReminderInVisibleList(page, reminderName);

      const reminderText = page.getByText(new RegExp(escapeRegExp(reminderName), 'i')).first();
      await expect(reminderText, 'Created reminder should be visible before editing').toBeVisible({ timeout: 15000 });

      const editClicked = await clickReminderCardActionByTitle(page, reminderName, 'edit');
      expect(editClicked, 'Reminder card should expose an edit action').toBeTruthy();

      dialog = page.getByRole('dialog').first();
      await expect(dialog, 'Reminder edit dialog should open').toBeVisible({ timeout: 15000 });

      const titleInput = dialog.getByRole('textbox', { name: /t[ií]tulo|titulo/i }).first()
        .or(dialog.getByPlaceholder(/t[ií]tulo|titulo/i).first())
        .or(dialog.getByRole('textbox').first());

      await expect(titleInput, 'Reminder edit form should expose title input').toBeVisible({ timeout: 10000 });
      await titleInput.fill(updatedReminderName);
      await submitReminderForm(page, dialog);
      await closeVisibleDialog(page).catch(() => {});

      await waitForReminderPersisted(page, updatedReminderName);
      const oldReminder = await getReminderFromApi(page, reminderName);
      expect(oldReminder, 'Original reminder title should not remain after edit').toBeFalsy();
    });

    await test.step('eliminar el recordatorio editado y validar que ya no exista', async () => {
      // Cerramos el ciclo CRUD eliminando el recordatorio QA para no acumular datos de prueba.
      await deleteCreatedReminderIfPossible(page, updatedReminderName);
      const deletedReminder = await getReminderFromApi(page, updatedReminderName);
      expect(deletedReminder, 'Updated reminder should not remain in API after delete').toBeFalsy();
    });
  });
});
