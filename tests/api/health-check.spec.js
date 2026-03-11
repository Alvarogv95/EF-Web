const { test, expect } = require('@playwright/test');

test('@regression API health check', async ({ request }) => {
  test.skip(
    !process.env.HEALTHCHECK_PATH,
    'Set HEALTHCHECK_PATH to enable the environment-specific health check.'
  );

  const response = await request.get(process.env.HEALTHCHECK_PATH);

  expect(response.status()).toBe(200);
});
