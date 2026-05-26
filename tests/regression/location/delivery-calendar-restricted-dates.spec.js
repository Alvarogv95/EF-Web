const { test, expect } = require('@playwright/test');
const { HomePage } = require('../../../pages/home.page');
const t = require('../../../helpers/storefront.testids');

// Objetivo:
// Validar que el calendario de fecha de entrega respete las restricciones del API.
// Validaciones clave:
// 1) La fecha restringida reportada por /api/state-city/restricted-date aparece deshabilitada en UI.
// 2) El usuario no puede seleccionarla desde el calendario.
// 3) El control permite navegar al siguiente mes sin romper el datepicker.

const MONTERREY_CATALOG_PATH = '/florerias-nuevo-leon/monterrey';
const STORE_ID = 1;
const CITY_ID = 15696;
const RESTRICTED_DATE_ENDPOINT = '/api/state-city/restricted-date';
const DELIVERY_DATE_PLACEHOLDER = /^Fecha de entrega$/i;
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function buildRestrictedDateUrl({ year, month }) {
  const params = new URLSearchParams({
    storeId: String(STORE_ID),
    cityId: String(CITY_ID),
    year: String(year),
    month: String(month),
  });

  return `${RESTRICTED_DATE_ENDPOINT}?${params}`;
}

function getCurrentMonthQuery() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
  };
}

function getNextMonthLabel({ year, month }) {
  const nextMonthDate = new Date(year, month, 1);
  return `${MONTH_NAMES_ES[nextMonthDate.getMonth()]} ${nextMonthDate.getFullYear()}`;
}

async function getRestrictedDateForCurrentMonth(request) {
  const currentMonth = getCurrentMonthQuery();
  const response = await request.get(buildRestrictedDateUrl(currentMonth), {
    failOnStatusCode: false,
  });

  expect(response.status(), 'El endpoint de fechas restringidas debe responder 200').toBe(200);
  const body = await response.json();

  const restrictedDate = (body.items || [])
    .map((item) => item.date)
    .find((date) => {
      const [year, month] = String(date || '').split('-').map(Number);
      return year === currentMonth.year && month === currentMonth.month;
    });

  return {
    ...currentMonth,
    restrictedDate,
  };
}

async function openCalendarOtherDayPanel(page, home) {
  const deliveryDateButton = await home.getActiveDeliveryDateButton();
  await expect(deliveryDateButton, 'El selector de fecha debe estar visible').toBeVisible({ timeout: 10000 });
  await expect(deliveryDateButton, 'El selector de fecha debe estar habilitado').toBeEnabled({ timeout: 10000 });

  await deliveryDateButton.click({ force: true, timeout: 5000 });
  const dialog = page
    .getByRole('dialog')
    .filter({ hasText: /Cu[aá]ndo lo entregamos|Fecha de entrega/i })
    .first();
  const overlay = page.locator('.v-overlay__content:visible').last();
  const container = (await dialog.isVisible().catch(() => false)) ? dialog : overlay;

  await expect(container, 'El datepicker debe abrir el panel de opciones').toBeVisible({ timeout: 10000 });

  const calendarVisible = async () =>
    container.getByText(/\bDom\b|\bLun\b|\bMar\b/i).first().isVisible().catch(() => false);

  await container.getByText(/^Otro día$/i).click({ force: true, timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);

  if (!(await calendarVisible())) {
    const otherDayRadio = container.locator('input[value="OTHER"]').first();
    const otherDayControl = otherDayRadio
      .locator('xpath=ancestor::*[contains(@class,"v-expansion-panel") or contains(@class,"v-selection-control")][1]')
      .first();
    await otherDayControl.click({ force: true, timeout: 5000 }).catch(async () => {
      await otherDayRadio.click({ force: true, timeout: 5000 });
    });
  }

  await expect(container.getByText(/\bDom\b|\bLun\b|\bMar\b/i).first(), 'El calendario mensual debe desplegarse').toBeVisible({
    timeout: 10000,
  });

  return {
    overlay: container,
    deliveryDateButton,
  };
}

function getCalendarDay(overlay, day) {
  return overlay
    .locator('.v-avatar, button, [role="button"]')
    .filter({ hasText: new RegExp(`^${day}$`) })
    .first();
}

async function isCalendarDayDisabled(dayLocator) {
  return dayLocator
    .evaluate((element) => {
      const className = String(element.className || '');
      return Boolean(
        className.includes('disabled') ||
          element.matches(':disabled') ||
          element.getAttribute('aria-disabled') === 'true' ||
          element.closest('[disabled], [aria-disabled="true"], .disabled')
      );
    })
    .catch(() => false);
}

test('@regression @location @calendar @shipping delivery calendar should disable restricted dates and allow month navigation', async ({ page, request, browserName }) => {
  test.setTimeout(180000);
  test.skip(browserName !== 'chromium', 'El calendario de entrega se estabiliza en chromium para evitar diferencias de UI entre navegadores.');

  const restrictedContext = await getRestrictedDateForCurrentMonth(request);
  test.skip(
    !restrictedContext.restrictedDate,
    `No hay fechas restringidas para ${restrictedContext.month}/${restrictedContext.year}; no se puede validar disabled en UI.`
  );

  const restrictedDay = Number(restrictedContext.restrictedDate.split('-')[2]);
  const expectedNextMonthLabel = getNextMonthLabel(restrictedContext);
  const home = new HomePage(page);

  await test.step('preparar contexto de Monterrey y abrir home', async () => {
    // Entramos primero al listado de Monterrey para que el storefront establezca
    // la cookie efldl de ciudad/tienda; después volvemos al Home y abrimos el
    // calendario completo sin depender del combo Estado/Ciudad.
    await page.goto(MONTERREY_CATALOG_PATH, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await home.goto();
  });

  let overlay;
  let deliveryDateButton;

  await test.step('abrir calendario y validar que la fecha restringida está deshabilitada', async () => {
    const openedCalendar = await openCalendarOtherDayPanel(page, home);
    overlay = openedCalendar.overlay;
    deliveryDateButton = openedCalendar.deliveryDateButton;

    const restrictedDayCell = getCalendarDay(overlay, restrictedDay);
    await expect(
      restrictedDayCell,
      `La fecha restringida ${restrictedContext.restrictedDate} debe existir en el calendario`
    ).toBeVisible({ timeout: 10000 });

    expect(
      await isCalendarDayDisabled(restrictedDayCell),
      `La fecha restringida ${restrictedContext.restrictedDate} debe estar deshabilitada`
    ).toBeTruthy();
  });

  await test.step('confirmar que la fecha restringida no se puede seleccionar', async () => {
    const restrictedDayCell = getCalendarDay(overlay, restrictedDay);
    await restrictedDayCell.click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);

    const selectedDateText = ((await deliveryDateButton.textContent().catch(() => '')) || '').trim();
    expect(
      selectedDateText,
      'El selector debe permanecer sin fecha seleccionada después de intentar usar una fecha restringida'
    ).toMatch(DELIVERY_DATE_PLACEHOLDER);
  });

  await test.step('navegar al siguiente mes dentro del calendario', async () => {
    const nextMonthButton = page.getByTestId(t.delivery.nextMonth).first();
    await expect(nextMonthButton, 'El botón de siguiente mes debe estar disponible').toBeVisible({ timeout: 10000 });
    await nextMonthButton.click({ force: true, timeout: 5000 });

    await expect(
      overlay.getByText(expectedNextMonthLabel, { exact: true }),
      'El calendario debe mostrar el siguiente mes después del click'
    ).toBeVisible({ timeout: 10000 });
  });
});
