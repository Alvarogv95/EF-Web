const { test, expect } = require('@playwright/test');

function getHealthCandidates() {
  const configured = process.env.HEALTHCHECK_PATH || process.env.HEALTHCHECK_URL || '';
  const defaults = [
    '/api/shopping-cart',
    '/api/v1/megamenu',
    '/api/state-city/availability',
  ];

  return [...new Set([configured, ...defaults].filter(Boolean))];
}

function isHtmlPayload(text) {
  return /^\s*<!doctype html/i.test(text);
}

test('@regression API health check', async ({ request }) => {
  const candidates = getHealthCandidates();
  test.skip(
    candidates.length === 0,
    'Set HEALTHCHECK_PATH or HEALTHCHECK_URL, or keep default API probes enabled.'
  );

  const attempts = [];

  for (const path of candidates) {
    const response = await request.get(path);
    const text = await response.text();
    const status = response.status();
    const html = isHtmlPayload(text);

    attempts.push({ path, status, html });

    if (status === 200 && !html) {
      console.log(`✅ Health probe OK: ${path} -> ${status}`);
      expect(status).toBe(200);
      return;
    }
  }

  throw new Error(`No healthy API probe found. Attempts: ${JSON.stringify(attempts)}`);
});
