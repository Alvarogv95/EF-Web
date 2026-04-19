function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestWithRetry(requestOrPage, method, endpoint, options = {}) {
  const {
    attempts = 4,
    retryStatuses = [502, 503, 504],
    retryDelayMs = 1000,
    ...requestOptions
  } = options;

  let lastResponse = null;

  for (let attempt = 0; attempt < attempts; attempt++) {
    lastResponse = await requestOrPage[method](endpoint, {
      failOnStatusCode: false,
      ...requestOptions,
    });

    if (!retryStatuses.includes(lastResponse.status()) || attempt === attempts - 1) {
      return lastResponse;
    }

    await sleep(retryDelayMs * (attempt + 1));
  }

  return lastResponse;
}

async function parseJsonResponse(response) {
  const text = await response.text();

  try {
    return { text, body: text ? JSON.parse(text) : null };
  } catch (_) {
    return { text, body: null };
  }
}

async function getJsonWithRetry(requestOrPage, endpoint, options = {}) {
  const response = await requestWithRetry(requestOrPage, 'get', endpoint, options);
  const { body, text } = await parseJsonResponse(response);
  return { response, body, text };
}

async function waitForAuthenticatedSession(page, options = {}) {
  const {
    timeoutMs = 15000,
    intervalMs = 1000,
  } = options;

  const startedAt = Date.now();
  let lastSession = null;

  while (Date.now() - startedAt < timeoutMs) {
    const response = await requestWithRetry(page.request, 'get', '/api/auth/session', {
      attempts: 2,
      retryDelayMs: 500,
    });

    if (response.status() === 200) {
      const { body } = await parseJsonResponse(response);
      lastSession = body;

      if (body?.user?.email) {
        return body;
      }
    }

    await page.waitForTimeout(intervalMs);
  }

  throw new Error(
    `Authenticated session should expose the logged-in email. Last session payload: ${JSON.stringify(lastSession)}`
  );
}

module.exports = {
  requestWithRetry,
  parseJsonResponse,
  getJsonWithRetry,
  waitForAuthenticatedSession,
};
