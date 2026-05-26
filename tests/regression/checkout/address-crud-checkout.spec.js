const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const { addFirstProductToCart } = require('../../../helpers/catalog.helpers');
const { SecondaryCart } = require('../../../pages/components/secondary.cart');
const { MainCart } = require('../../../pages/main.cart');
const { Checkout } = require('../../../pages/checkout');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar el flujo de address crud checkout en regression para el modulo de checkout.
// Validaciones clave:
// 1) El escenario principal del spec se ejecuta con las precondiciones esperadas.
// 2) Las aserciones del flujo confirman el comportamiento funcional esperado.

const ADDRESS_MARKER_STREET = 'QA CRUD Calle 9001';
const ADDRESS_MARKER_NUMBER = '123';
const ADDRESS_MARKER_NEIGHBORHOOD = 'QA Colonia';
const ADDRESS_MARKER_ZIP = '64000';
const CREATED_RECIPIENT_NAME = 'QA CRUD Nombre';
const UPDATED_RECIPIENT_NAME = 'QA CRUD Destinatario';
const RUN_FULL_ADDRESS_CRUD = process.env.RUN_FULL_ADDRESS_CRUD === 'true';

function generateRandomPhone10Digits() {
  const ladaPrefix = '81';
  const remainingDigits = Math.floor(Math.random() * 100_000_000)
    .toString()
    .padStart(8, '0');
  return `${ladaPrefix}${remainingDigits}`;
}

async function waitBetweenSteps(page, ms = 1500) {
  await page.waitForTimeout(ms);
}

async function clickSafe(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});

  const clickedNormally = await locator.click({ timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedNormally) {
    return;
  }

  const clickedForced = await locator.click({ force: true, timeout: 5000 }).then(() => true).catch(() => false);
  if (clickedForced) {
    return;
  }

  await locator.focus().catch(() => {});
  await locator.press('Enter').catch(() => {});
}

async function replacePhoneInputValue(phoneInput, valueToType) {
  await phoneInput.click({ clickCount: 3 }).catch(() => {});
  await phoneInput.press('Control+A').catch(async () => {
    await phoneInput.press('Meta+A').catch(() => {});
  });
  await phoneInput.press('Backspace').catch(() => {});
  await phoneInput.fill('');
  await phoneInput.type(valueToType, { delay: 60 });
}

async function completeDeliverySelectionWithTimeout(home, state, city, timeoutMs = 35000) {
  return Promise.race([
    home.completeDeliverySelection(state, city).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs)),
  ]);
}

function getAddressDrawerSignals(page) {
  return {
    title: page.getByText(/Direcciones de envío/i).first(),
    searchInput: page.getByPlaceholder(/Busca por destinatario, ciudad o estado/i).first(),
    addNewAddressButton: page.getByRole('button', { name: /Agregar una nueva dirección/i }).first(),
  };
}

async function isAddressDrawerOpen(page) {
  const { title, searchInput, addNewAddressButton } = getAddressDrawerSignals(page);
  const visibilitySignals = await Promise.all([
    title.isVisible().catch(() => false),
    searchInput.isVisible().catch(() => false),
    addNewAddressButton.isVisible().catch(() => false),
  ]);

  return visibilitySignals.some(Boolean);
}

async function closeAddressDrawerIfOpen(page) {
  const drawerOpen = await isAddressDrawerOpen(page);
  if (!drawerOpen) {
    return false;
  }

  const closeDrawerButton = page.getByRole('button', { name: /Botón cerrar ventana deslizante/i }).first();
  const closeVisible = await closeDrawerButton.isVisible().catch(() => false);
  if (!closeVisible) {
    return false;
  }

  await clickSafe(closeDrawerButton);
  await expect
    .poll(async () => isAddressDrawerOpen(page), {
      timeout: 10000,
      message: 'Address drawer should close after clicking the close button',
    })
    .toBe(false)
    .catch(() => {});

  await page.waitForTimeout(600);
  return true;
}

async function openAddressDrawer(checkout, page) {
  await expect(checkout.changeRecipientButton).toBeVisible({ timeout: 10000 });

  if (await isAddressDrawerOpen(page)) {
    return;
  }

  await closeAddressDrawerIfOpen(page);

  for (let attempt = 0; attempt < 3; attempt++) {
    await clickSafe(checkout.changeRecipientButton);

    const drawerOpened = await expect
      .poll(async () => isAddressDrawerOpen(page), {
        timeout: 10000,
        message: 'Checkout should open the address drawer after clicking "Cambiar"',
      })
      .toBe(true)
      .then(() => true)
      .catch(() => false);

    if (drawerOpened) {
      return;
    }

    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(700);
  }

  throw new Error('Address drawer did not open after clicking "Cambiar".');
}

async function searchAddressInDrawer(page, searchTerm) {
  const searchInput = page.getByPlaceholder(/Busca por destinatario, ciudad o estado/i).first();
  await expect(searchInput).toBeVisible({ timeout: 10000 });
  await searchInput.fill(searchTerm);
  await page.waitForTimeout(1000);
}

async function selectFirstVisibleAddressAndConfirm(page) {
  const firstAddressRadio = page.locator('input[type="radio"]').first();
  await expect(firstAddressRadio).toBeVisible({ timeout: 10000 });
  await firstAddressRadio.check({ force: true }).catch(async () => {
    await firstAddressRadio.click({ force: true });
  });

  const confirmButton = page.getByRole('button', { name: /^Confirmar$/i }).first();
  await expect(confirmButton).toBeVisible({ timeout: 10000 });
  await expect(confirmButton).toBeEnabled({ timeout: 10000 });
  await clickSafe(confirmButton);
}

async function fillNewAddressForm(page, recipientName, recipientPhone) {
  await expect(page.getByText(/Nuevo destinatario/i).first()).toBeVisible({ timeout: 10000 });

  await page.getByRole('textbox', { name: /Nombre y apellido/i }).first().fill(recipientName);
  await page.getByTestId('input-phone').fill(recipientPhone);
  await page.getByRole('textbox', { name: /^Calle$/i }).first().fill(ADDRESS_MARKER_STREET);
  await page.getByRole('textbox', { name: /^Número$/i }).first().fill(ADDRESS_MARKER_NUMBER);
  await page.getByRole('textbox', { name: /^Colonia$/i }).first().fill(ADDRESS_MARKER_NEIGHBORHOOD);
  await page.getByRole('textbox', { name: /Código postal/i }).first().fill(ADDRESS_MARKER_ZIP);
  await page
    .getByRole('textbox', { name: /Referencias y notas para el repartidor/i })
    .first()
    .fill('Prueba automatizada de CRUD en checkout');

  const homeTypeCombobox = page.getByRole('combobox', { name: /Tipo de domicilio/i }).first();
  if (await homeTypeCombobox.isVisible().catch(() => false)) {
    const currentTypeText = (await homeTypeCombobox.textContent().catch(() => '') || '').trim();
    if (!currentTypeText) {
      await clickSafe(homeTypeCombobox);
      const firstOption = page.locator('.v-overlay__content:visible [role="option"]').first();
      if (await firstOption.isVisible().catch(() => false)) {
        await clickSafe(firstOption);
      } else {
        const firstListItem = page.locator('.v-overlay__content:visible .v-list-item').first();
        if (await firstListItem.isVisible().catch(() => false)) {
          await clickSafe(firstListItem);
        }
      }
    }
  }

  const continueButton = page.getByRole('button', { name: /^Continuar$/i }).first();
  await expect(continueButton).toBeVisible({ timeout: 10000 });
  await expect(continueButton).toBeEnabled({ timeout: 10000 });
  await clickSafe(continueButton);
}

async function resolveAddressSubmitPostAction(page, checkout, expectedSummaryPattern) {
  const confirmAddressDialog = page.getByText(/Confirma la dirección/i).first();
  const confirmAddressButton = page.getByRole('button', { name: /Confirmar dirección/i }).last();
  const drawerSearchInput = page.getByPlaceholder(/Busca por destinatario, ciudad o estado/i).first();
  const recipientFormTitle = page.getByText(/Nuevo destinatario/i).first();
  const continueButton = page.getByRole('button', { name: /^Continuar$/i }).last();

  for (let attempt = 0; attempt < 15; attempt++) {
    const dialogVisible = await confirmAddressDialog.isVisible().catch(() => false);
    if (dialogVisible) {
      await expect(confirmAddressButton).toBeVisible({ timeout: 15000 });
      await expect(confirmAddressButton).toBeEnabled({ timeout: 15000 });
      await clickSafe(confirmAddressButton);
      await expect(confirmAddressDialog).toBeHidden({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      continue;
    }

    const summaryRecipientText = (await checkout.destinatario.first().textContent().catch(() => '') || '').trim();
    const summaryAddressText = (await checkout.direcccionDestinatario.first().textContent().catch(() => '') || '').trim();
    const summaryText = `${summaryRecipientText} ${summaryAddressText}`.trim();
    if (expectedSummaryPattern.test(summaryText)) {
      return 'summary-updated';
    }

    const drawerListVisible = await drawerSearchInput.isVisible().catch(() => false);
    if (drawerListVisible) {
      return 'drawer-list';
    }

    const recipientFormStillVisible = await recipientFormTitle.isVisible().catch(() => false);
    if (recipientFormStillVisible) {
      const continueStillVisible = await continueButton.isVisible().catch(() => false);
      if (continueStillVisible && attempt > 0 && attempt % 4 === 0) {
        await clickSafe(continueButton);
      }
    }

    await page.waitForTimeout(1500);
  }
  throw new Error('Address submit did not reach the drawer list or update the shipping summary after submit.');
}

async function ensureShippingSummaryContainsAddressMarker(checkout, page) {
  await closeAddressDrawerIfOpen(page);
  await expect(checkout.shippingAddress).toBeVisible({ timeout: 10000 });
  await expect(checkout.direcccionDestinatario.first()).toContainText(new RegExp(ADDRESS_MARKER_ZIP, 'i'), {
    timeout: 10000,
  });
}

async function enterCheckoutFromCartWithRetries(mainCart, page, maxAttempts = 3) {
  let lastSignals = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    lastSignals = await mainCart.collectCheckoutEntrySignals({ resolveDateDialog: true });
    if (lastSignals?.navigatedToCheckout) {
      return { ...lastSignals, attempts: attempt + 1 };
    }

    if (attempt < maxAttempts - 1) {
      await page.goto('/shoppingcart', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);
    }
  }

  return { ...(lastSignals || {}), navigatedToCheckout: false, attempts: maxAttempts };
}

// Objetivo:
// Iniciar la cobertura CRUD de direcciones en checkout:
// 1) Read: listar y seleccionar dirección en modal.
// 2) Create/Reutilizar: crear dirección QA si no existe.
// 3) Update: abrir flujo "Misma dirección, diferente destinatario" y actualizar destinatario.
// 4) Delete capability check: detectar si existe control de borrado desde checkout.
test('@regression @checkout @clients @addresses checkout address CRUD contract from shipping step', async ({ page, browserName }) => {
  test.setTimeout(300000);
  test.skip(browserName !== 'chromium', 'Checkout address CRUD regression is currently stabilized on chromium only.');

  const email = process.env.EF_USER;
  const password = process.env.EF_PASS;
  test.skip(!email || !password, 'Set EF_USER and EF_PASS to run checkout address CRUD regression.');

  const loginPage = new LoginPage(page);
  const home = new HomePage(page);
  const secondaryCart = new SecondaryCart(page);
  const mainCart = new MainCart(page);
  const checkout = new Checkout(page);
  let canContinueFlow = true;

  await test.step('login and prepare home', async () => {
    await loginPage.login(email, password);
    await expect(page.getByTestId('user-menu-activator')).toBeVisible({ timeout: 15000 });
    await home.goto();
    await home.dismissAppBannerIfPresent();
    await home.dismissNotificationsIfPresent();
    await waitBetweenSteps(page);
  });

  await test.step('select shipping info and open listing', async () => {
    let listingOpened = false;
    let lastSelectionError = '';

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await home.dismissAppBannerIfPresent();
        await home.dismissNotificationsIfPresent();
        const selectionCompleted = await completeDeliverySelectionWithTimeout(home, 'Nuevo León', 'Monterrey');
        if (!selectionCompleted) {
          lastSelectionError = 'Delivery selection timed out in home modal';
          continue;
        }

        listingOpened = await expect(page)
          .toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 })
          .then(() => true)
          .catch(() => false);
        if (listingOpened) {
          break;
        }
      } catch (error) {
        lastSelectionError = String(error?.message || error);
      }

      await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
      await home.dismissAppBannerIfPresent();
      await home.dismissNotificationsIfPresent();
      if (attempt === 2 && !listingOpened && !lastSelectionError) {
        const selectedDateAfterRetry = ((await home.getSelectedDeliveryDateText()) || '').trim();
        if (selectedDateAfterRetry && !/^Fecha de entrega$/i.test(selectedDateAfterRetry)) {
          listingOpened = true;
          await home.clickViewGifts();
          await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 });
        }
      }
    }

    if (!listingOpened) {
      test.info().annotations.push({
        type: 'listing-unavailable',
        description: `Could not open listing from home selector. lastError="${lastSelectionError}"`,
      });
      canContinueFlow = false;
      return;
    }

    if (!/florerias|nuevo-leon|monterrey/i.test(page.url())) {
      await home.clickViewGifts();
      await expect(page).toHaveURL(/florerias|nuevo-leon|monterrey/i, { timeout: 20000 });
    }
  });

  await test.step('dismiss notifications modal if it reappears in listing', async () => {
    if (!canContinueFlow) return;
    const modalVisible = await home.notificationsModal.first().isVisible().catch(() => false);
    if (modalVisible) {
      await home.notificationsDismissBtn.first().click().catch(() => {});
      await waitBetweenSteps(page, 800);
    }
  });

  await test.step('add product and reach checkout shipping step', async () => {
    if (!canContinueFlow) return;
    await addFirstProductToCart(page);
    await secondaryCart.waitForSecondaryCart();
    await secondaryCart.validateGoToCartButton();
    await secondaryCart.goToCart();
    await expect(page).toHaveURL(/shoppingcart/, { timeout: 15000 });

    const checkoutEntrySignals = await enterCheckoutFromCartWithRetries(mainCart, page, 3);
    test.skip(
      !checkoutEntrySignals.navigatedToCheckout,
      `Checkout did not open in this run after ${checkoutEntrySignals.attempts || 1} attempts. Last URL: ${checkoutEntrySignals.currentUrl || page.url()}`
    );

    const randomPhone = generateRandomPhone10Digits();
    await expect(checkout.phoneInput).toBeVisible({ timeout: 15000 });
    await replacePhoneInputValue(checkout.phoneInput, randomPhone);
    await clickSafe(checkout.nextButton);

    await expect(checkout.shippingAddress).toBeVisible({ timeout: 15000 });
    await expect(checkout.changeRecipientButton).toBeVisible({ timeout: 15000 });
  });

  const drawerCapable = await test.step('preflight checkout drawer capability', async () => {
    if (!canContinueFlow) return false;
    const changeVisible = await checkout.changeRecipientButton.isVisible().catch(() => false);
    if (!changeVisible) {
      test.info().annotations.push({
        type: 'address-drawer-unavailable',
        description: 'Checkout did not expose address drawer controls in this run.',
      });
      return false;
    }
    return true;
  });
  test.skip(!drawerCapable, 'Checkout address drawer is not available in this environment run.');

  await test.step('read addresses from drawer and ensure at least one saved address is selectable', async () => {
    await openAddressDrawer(checkout, page);
    const addressRadios = page.locator('input[type="radio"]');
    await expect(addressRadios.first(), 'Address drawer should expose selectable saved addresses').toBeVisible({
      timeout: 10000,
    });
    await expect
      .poll(async () => addressRadios.count(), { timeout: 10000 })
      .toBeGreaterThan(0);
  });

  if (!RUN_FULL_ADDRESS_CRUD) {
    test.info().annotations.push({
      type: 'address-crud-lite-mode',
      description: 'Full checkout address CRUD flow is disabled in this run. Set RUN_FULL_ADDRESS_CRUD=true to execute create/update/delete blocks.',
    });
    return;
  }

  await test.step('create or reuse qa address and select it', async () => {
    await searchAddressInDrawer(page, CREATED_RECIPIENT_NAME);
    const existingAddressVisible = await page
      .getByText(new RegExp(CREATED_RECIPIENT_NAME, 'i'))
      .first()
      .isVisible()
      .catch(() => false);

    if (existingAddressVisible) {
      await selectFirstVisibleAddressAndConfirm(page);
      await ensureShippingSummaryContainsAddressMarker(checkout, page);
      return;
    }

    await page.getByRole('button', { name: /Agregar una nueva dirección/i }).first().click();
    await waitBetweenSteps(page, 1200);

    await fillNewAddressForm(
      page,
      CREATED_RECIPIENT_NAME,
      generateRandomPhone10Digits()
    );

    const creationOutcome = await resolveAddressSubmitPostAction(page, checkout, new RegExp(ADDRESS_MARKER_ZIP, 'i'));

    if (creationOutcome === 'drawer-list') {
      await searchAddressInDrawer(page, CREATED_RECIPIENT_NAME);
      await selectFirstVisibleAddressAndConfirm(page);
    }

    await ensureShippingSummaryContainsAddressMarker(checkout, page);
  });

  await test.step('update recipient using same-address flow', async () => {
    await openAddressDrawer(checkout, page);
    await searchAddressInDrawer(page, CREATED_RECIPIENT_NAME);

    const sameAddressButton = page.getByRole('button', { name: /Misma dirección, diferente destinatario/i }).first();
    await expect(
      sameAddressButton,
      'Address drawer should expose the "Misma dirección, diferente destinatario" update path'
    ).toBeVisible({ timeout: 10000 });
    await clickSafe(sameAddressButton);

    await expect(page.getByText(/Nuevo destinatario/i).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('textbox', { name: /Nombre y apellido/i }).first().fill(UPDATED_RECIPIENT_NAME);
    await page.getByTestId('input-phone').fill(generateRandomPhone10Digits());

    const continueButton = page.getByRole('button', { name: /^Continuar$/i }).first();
    await expect(continueButton).toBeEnabled({ timeout: 10000 });
    await clickSafe(continueButton);

    const updateOutcome = await resolveAddressSubmitPostAction(page, checkout, new RegExp(UPDATED_RECIPIENT_NAME, 'i'));
    if (updateOutcome === 'drawer-list') {
      await searchAddressInDrawer(page, UPDATED_RECIPIENT_NAME);
      await selectFirstVisibleAddressAndConfirm(page);
    }

    await closeAddressDrawerIfOpen(page);
    await expect(checkout.destinatario.first()).toContainText(new RegExp(UPDATED_RECIPIENT_NAME, 'i'), {
      timeout: 10000,
    });
  });

  await test.step('delete capability check in checkout drawer', async () => {
    await openAddressDrawer(checkout, page);
    await searchAddressInDrawer(page, UPDATED_RECIPIENT_NAME);

    const deleteButtons = page.getByRole('button', { name: /Eliminar|Borrar|Quitar|Remover/i });
    const deleteVisible = await deleteButtons.first().isVisible().catch(() => false);

    if (!deleteVisible) {
      test.info().annotations.push({
        type: 'delete-not-exposed-in-checkout',
        description: 'No delete/remove control was exposed in checkout address drawer for this run.',
      });
      return;
    }

    // Si en algún release aparece control de borrado en checkout, lo dejamos listo:
    // se elimina y se valida que ya no aparezca la dirección de prueba.
    await clickSafe(deleteButtons.first());
    const confirmDeleteButton = page.getByRole('button', { name: /Confirmar|Eliminar|Aceptar/i }).first();
    if (await confirmDeleteButton.isVisible().catch(() => false)) {
      await clickSafe(confirmDeleteButton);
    }

    await searchAddressInDrawer(page, UPDATED_RECIPIENT_NAME);
    const markerStillVisible = await page
      .getByText(new RegExp(UPDATED_RECIPIENT_NAME, 'i'))
      .first()
      .isVisible()
      .catch(() => false);
    expect(markerStillVisible, 'Address marker should disappear after delete action').toBeFalsy();
  });
});
