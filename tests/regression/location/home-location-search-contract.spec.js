const { test, expect } = require('@playwright/test');
const { SelectDate } = require('../../../helpers/DateToday.helper');
const { HomePage } = require('../../../pages/home.page');
const { Search } = require('../../../pages/components/search');
const {
  clickViewGiftsFromHome,
  selectHomeLocation,
} = require('../../helpers/home-shipping-selector.helper');

const TARGET_STATE = 'Nuevo León';
const TARGET_CITY = 'Monterrey';
const EXPECTED_STORE = 'florerias-nuevo-leon';
const EXPECTED_CITY = 'monterrey';
const EXPECTED_CITY_LABEL = /monterrey/i;
const WRONG_STORE = /ciudad-de-mexico|distrito-federal/i;
const WRONG_CITY = /benito-juarez/i;
const WRONG_CITY_LABEL = /benito\s*ju[aá]rez|naucalpan|ciudad de m[eé]xico|cdmx/i;

function isProductQueryForListing(response) {
  const request = response.request();
  const url = new URL(response.url());
  return request.method() === 'GET'
    && url.pathname === '/api/product/query'
    && url.searchParams.has('store')
    && url.searchParams.has('city');
}

function assertProductQueryLocation(response) {
  const url = new URL(response.url());
  const store = url.searchParams.get('store') || '';
  const city = url.searchParams.get('city') || '';

  expect(store, 'Product query should use the selected home state/store').toBe(EXPECTED_STORE);
  expect(city, 'Product query should use the selected home city').toBe(EXPECTED_CITY);
  expect(store, 'Product query should not use Ciudad de México store').not.toMatch(WRONG_STORE);
  expect(city, 'Product query should not use Benito Juárez city').not.toMatch(WRONG_CITY);
}

test.describe('Location — Home search uses selected city catalog context', () => {
  test('@regression @catalog @search @location @home home location search should request Monterrey catalog after selecting Nuevo Leon', async ({ page }) => {
    test.setTimeout(120000);

    const home = new HomePage(page);
    const search = new Search(page);

    await test.step(`select ${TARGET_STATE} > ${TARGET_CITY} from home`, async () => {
      await home.goto();

      const locationSelected = await selectHomeLocation(page, TARGET_STATE, TARGET_CITY)
        .then(() => true)
        .catch(() => false);

      if (!locationSelected) {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await selectHomeLocation(page, TARGET_STATE, TARGET_CITY);
      }

      await SelectDate(page);
    });

    const productQueryPromise = page.waitForResponse(
      (response) => response.status() === 200 && isProductQueryForListing(response),
      { timeout: 20000 }
    );

    await test.step('click "Ver regalos" and capture product query', async () => {
      await clickViewGiftsFromHome(page);
    });

    const productQueryResponse = await test.step('validate product query uses selected location', async () => {
      const response = await productQueryPromise;
      assertProductQueryLocation(response);
      return response;
    });

    await test.step('validate listing URL and visible products match selected location', async () => {
      await expect(page, 'Home search should navigate to Nuevo León / Monterrey listing').toHaveURL(
        new RegExp(`${EXPECTED_STORE}/${EXPECTED_CITY}`, 'i'),
        { timeout: 15000 }
      );

      await search.validateResultsPageLoaded();

      const sendToCity = page
        .locator('.delivery-menu, [class*="delivery-menu"], nav')
        .getByText(EXPECTED_CITY_LABEL)
        .first();
      await expect(sendToCity, 'The visible delivery location should match the selected home city').toBeVisible({
        timeout: 10000,
      });

      const seoHeading = page.locator('main h1').filter({ hasText: EXPECTED_CITY_LABEL }).first();
      await expect(seoHeading, 'The listing heading should mention the selected home city').toBeVisible({
        timeout: 10000,
      });

      const pageText = ((await page.locator('main').innerText().catch(() => '')) || '').trim();
      expect(pageText, 'The listing content should not mention a different city from a previous search').not.toMatch(WRONG_CITY_LABEL);

      const count = await search.getResultsCountValue();
      expect(count, 'Monterrey listing should show products').toBeGreaterThan(0);

      const body = await productQueryResponse.json();
      expect(body.count, 'Product query response should include Monterrey products').toBeGreaterThan(0);
      expect(Array.isArray(body.items), 'Product query response should include items').toBe(true);
      expect(body.items.length, 'Product query response should include at least one item').toBeGreaterThan(0);
    });
  });
});
