import { test, expect } from '@playwright/test';

test('@regression API health check', async ({ request }) => {
  const response = await request.get('/api/health');

  expect(response.status()).toBe(200);

  const body = await response.json();
  expect(body.status).toBe('ok');
});