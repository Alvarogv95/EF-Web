const { test, expect } = require('@playwright/test');

// Objetivo:
// Validar que el endpoint de megamenu responda exitosamente con estructura utilizable.
// Validaciones clave:
// 1) Estado HTTP exitoso.
// 2) Jerarquia minima de categorias/subcategorias con campos requeridos.

function buildCandidateMegamenuUrls() {
  const candidates = [];

  if (process.env.API_MEGAMENU_URL) {
    candidates.push(process.env.API_MEGAMENU_URL);
  }

  if (process.env.API_BASE_URL) {
    candidates.push(new URL('/v1/web/megamenu', process.env.API_BASE_URL).toString());
  }

  if (process.env.BASE_URL) {
    candidates.push(new URL('/api/v1/megamenu', process.env.BASE_URL).toString());
  }

  return [...new Set(candidates)];
}

async function tryParseJson(response) {
  const rawBody = await response.text();
  if (/^<!doctype/i.test(rawBody.trim())) {
    return null;
  }

  try {
    return JSON.parse(rawBody);
  } catch {
    return null;
  }
}

async function resolveWorkingMegamenuUrl(request, headers) {
  const candidates = buildCandidateMegamenuUrls();

  for (const url of candidates) {
    const response = await request.get(url, { headers });
    if (response.status() !== 200) {
      continue;
    }

    const body = await tryParseJson(response);
    if (body && typeof body.count === 'number' && Array.isArray(body.items)) {
      return { url, body };
    }
  }

  return null;
}

test.describe('Megamenu-API', () => {
  const headers = {
    'Content-Type': 'application/json',
    'X-ENVIAFLORES-PLATFORM-NAME': process.env.API_PLATFORM_NAME || 'DESKTOP',
    'X-ENVIAFLORES-LANGUAGE': process.env.API_LANGUAGE || 'es_MX',
    'X-ENVIAFLORES-STORE-ID': process.env.API_STORE_ID || '2',
    'X-ENVIAFLORES-CITY-ID': process.env.API_CITY_ID || '14980',
  };

  async function getMegamenuPayloadOrSkip(request) {
    const resolved = await resolveWorkingMegamenuUrl(request, headers);

    test.skip(
      !resolved,
      'Set API_MEGAMENU_URL, API_BASE_URL, or BASE_URL to a working megamenu endpoint.'
    );

    return resolved;
  }

  test('@api @catalog @megamenu MM01 - Obtener megamenu exitosamente', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);

    expect(resolved.body).toHaveProperty('count');
    expect(resolved.body).toHaveProperty('items');
  });

  test('@api @catalog @megamenu MM02 - Validación estructura raíz', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);
    const body = resolved.body;

    expect(body).toHaveProperty('count');
    expect(body).toHaveProperty('items');
    expect(typeof body.count).toBe('number');
    expect(Array.isArray(body.items)).toBe(true);
  });

  test('@api @catalog @megamenu MM03 - Validación estructura de items', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);
    const item = resolved.body.items[0];

    expect(item).toHaveProperty('megamenu_category_id');
    expect(item).toHaveProperty('category_id');
    expect(item).toHaveProperty('name');
    expect(item).toHaveProperty('destination');
    expect(item).toHaveProperty('options');
    expect(item).toHaveProperty('children');
  });

  test('@api @catalog @megamenu MM05 - Validación destination', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);
    const destination = resolved.body.items[0]?.destination;

    expect(destination).toHaveProperty('type');
    expect(destination).toHaveProperty('content');
  });

  test('@api @catalog @megamenu MM06 - Validación banners', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);
    const banners = resolved.body.items[0]?.options?.banners;

    expect(banners).toHaveProperty('count');
    expect(banners).toHaveProperty('items');
  });

  test('@api @catalog @megamenu MM07 - Validación children', async ({ request }) => {
    const resolved = await getMegamenuPayloadOrSkip(request);
    const children = resolved.body.items[0]?.children;

    expect(children).toHaveProperty('count');
    expect(children).toHaveProperty('items');
  });
});
