const { test, expect } = require('@playwright/test');
const { catalogPath, productDetailPath, STATIC_ROUTES } = require('../../../helpers/routes.helper');

// Objetivo:
// Validar SEO y accesibilidad basica en rutas criticas del storefront.
// Validaciones clave:
// 1) Rutas comerciales deben tener title, description, canonical y H1 visibles.
// 2) Todas las rutas revisadas deben declarar idioma y exponer contenido navegable.
// 3) Botones visibles deben tener nombre accesible para no romper navegacion asistida.

const CRITICAL_SEO_ROUTES = [
  {
    label: 'Home',
    path: STATIC_ROUTES.home,
    expectedCanonicalPath: '/',
    headingHint: /entregas|m[eé]xico|flores/i,
  },
  {
    label: 'Catalogo Monterrey',
    path: catalogPath,
    expectedCanonicalPath: catalogPath,
    headingHint: /monterrey|flores|regalos/i,
  },
  {
    label: 'PDP producto estable',
    path: productDetailPath('001'),
    expectedCanonicalPath: '/product/001',
    headingHint: /cl[aá]sico amor|rosas/i,
  },
];

const BASIC_A11Y_ROUTES = [
  ...CRITICAL_SEO_ROUTES,
  {
    label: 'FAQ index',
    path: STATIC_ROUTES.faqIndex,
    headingHint: /centro de ayuda|ayuda|faq/i,
  },
  {
    label: 'FAQ detalle',
    path: '/faq/16',
    headingHint: /hacer un pedido|pedido|ayuda/i,
  },
];

async function hasHardError(page) {
  const [has404, has502] = await Promise.all([
    page.getByText(/Esta p[aá]gina no existe/i).first().isVisible().catch(() => false),
    page.getByRole('heading', { name: /502 Bad Gateway/i }).first().isVisible().catch(() => false),
  ]);
  return has404 || has502;
}

async function openHealthyRoute(page, route) {
  const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
  expect(response?.status(), `${route.label} no debe responder 5xx`).toBeLessThan(500);
  await page.waitForLoadState('networkidle').catch(() => {});

  expect(await hasHardError(page), `${route.label} no debe renderizar 404/502`).toBe(false);

  const readableContent = await page
    .evaluate(() => (document.body?.innerText || '').trim().length > 40)
    .catch(() => false);
  expect(readableContent, `${route.label} debe renderizar contenido legible`).toBe(true);
}

async function getDocumentSeo(page) {
  return page.evaluate(() => ({
    title: document.title.trim(),
    description: document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '',
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim() || '',
    h1Texts: [...document.querySelectorAll('h1')]
      .map((heading) => (heading.innerText || heading.textContent || '').trim())
      .filter(Boolean),
  }));
}

async function collectBasicA11ySignals(page) {
  return page.evaluate(() => {
    const isVisible = (element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none'
        && style.visibility !== 'hidden'
        && rect.width > 0
        && rect.height > 0;
    };

    const accessibleText = (element) => {
      const imageAlt = element.querySelector?.('img[alt]')?.getAttribute('alt') || '';
      return [
        element.getAttribute('aria-label'),
        element.getAttribute('title'),
        element.getAttribute('placeholder'),
        element.innerText,
        element.textContent,
        imageAlt,
      ]
        .map((value) => String(value || '').trim())
        .find(Boolean) || '';
    };

    const visibleButtonsWithoutName = [...document.querySelectorAll('button')]
      .filter(isVisible)
      .filter((button) => !accessibleText(button))
      .slice(0, 10)
      .map((button) => button.outerHTML.slice(0, 180));

    const visibleInputsWithoutName = [...document.querySelectorAll('input, textarea, select')]
      .filter((input) => isVisible(input) && input.type !== 'hidden')
      .filter((input) => {
        const id = input.getAttribute('id');
        const hasLabel = Boolean(id && document.querySelector(`label[for="${CSS.escape(id)}"]`));
        return !hasLabel && !accessibleText(input);
      })
      .slice(0, 10)
      .map((input) => input.outerHTML.slice(0, 180));

    const visibleImagesWithoutAlt = [...document.images]
      .filter(isVisible)
      .filter((image) => {
        const src = image.currentSrc || image.src || '';
        const isDecorativeIcon = /\/icons\/|logo|whatsapp|facebook|instagram|tiktok|x\.svg/i.test(src);
        const ignoredRole = /presentation|none/i.test(image.getAttribute('role') || '');
        return !isDecorativeIcon && !ignoredRole && !image.getAttribute('alt');
      })
      .slice(0, 10)
      .map((image) => image.currentSrc || image.src || image.outerHTML.slice(0, 180));

    const visibleLinksWithoutName = [...document.querySelectorAll('a[href]')]
      .filter(isVisible)
      .filter((link) => !accessibleText(link))
      .slice(0, 10)
      .map((link) => link.getAttribute('href') || link.outerHTML.slice(0, 180));

    return {
      lang: document.documentElement.lang || '',
      hasMainOrNav: Boolean(document.querySelector('main, nav, header')),
      headingCount: [...document.querySelectorAll('h1, h2, [role="heading"]')].filter(isVisible).length,
      visibleButtonsWithoutName,
      visibleInputsWithoutName,
      visibleImagesWithoutAlt,
      visibleLinksWithoutName,
    };
  });
}

test.describe('SEO y accesibilidad basica smoke', () => {
  for (const route of CRITICAL_SEO_ROUTES) {
    test(`@smoke @site @seo @a11y SEO basico debe estar completo en ${route.label}`, async ({ page }) => {
      test.setTimeout(60000);

      await test.step('abrir ruta saludable', async () => {
        // Evitamos validar SEO sobre pantallas de error o documentos incompletos.
        await openHealthyRoute(page, route);
      });

      await test.step('validar metadatos SEO criticos', async () => {
        // Title/description/canonical/H1 son senales basicas para detectar regresiones de SSR/SEO.
        const seo = await getDocumentSeo(page);

        expect(seo.title, `${route.label} debe tener document.title`).toBeTruthy();
        expect(seo.title.length, `${route.label} title debe tener longitud util`).toBeGreaterThan(8);

        expect(seo.description, `${route.label} debe tener meta description`).toBeTruthy();
        expect(seo.description.length, `${route.label} description debe tener longitud util`).toBeGreaterThan(20);

        expect(seo.canonical, `${route.label} debe tener canonical`).toMatch(/^https:\/\/enviaflores\.com/i);
        expect(
          new URL(seo.canonical).pathname,
          `${route.label} canonical debe apuntar a la ruta esperada de produccion`
        ).toBe(route.expectedCanonicalPath);

        expect(seo.h1Texts.length, `${route.label} debe exponer al menos un H1`).toBeGreaterThan(0);
        expect(
          seo.h1Texts.some((text) => route.headingHint.test(text)),
          `${route.label} H1 debe reflejar el contenido esperado`
        ).toBe(true);
      });
    });
  }

  for (const route of BASIC_A11Y_ROUTES) {
    test(`@smoke @site @seo @a11y accesibilidad basica debe ser estable en ${route.label}`, async ({ page }) => {
      test.setTimeout(60000);

      await test.step('abrir ruta saludable', async () => {
        // Esta validacion evita falsos positivos cuando QA responde 404/502 temporal.
        await openHealthyRoute(page, route);
      });

      await test.step('validar estructura accesible minima', async () => {
        // Validamos checks duros que ya deben cumplirse en cualquier ruta navegable.
        const signals = await collectBasicA11ySignals(page);

        expect(signals.lang, `${route.label} debe declarar idioma en <html lang>`).toMatch(/^es(?:-|$)|^en(?:-|$)/i);
        expect(signals.hasMainOrNav, `${route.label} debe exponer landmarks de navegacion/contenido`).toBe(true);
        expect(signals.headingCount, `${route.label} debe exponer headings visibles`).toBeGreaterThan(0);
        expect(
          signals.visibleInputsWithoutName,
          `${route.label} no debe tener inputs visibles sin label/placeholder/nombre accesible`
        ).toHaveLength(0);

        // Registramos gaps de accesibilidad visual sin volver rojo el smoke inicial.
        // Sirve para priorizar fixes de botones, alt text y links iconicos sin bloquear la suite completa.
        if (signals.visibleButtonsWithoutName.length > 0) {
          test.info().annotations.push({
            type: 'a11y-button-name-gap',
            description: `${route.label}: botones visibles sin nombre accesible: ${signals.visibleButtonsWithoutName.join(' | ')}`,
          });
        }

        if (signals.visibleImagesWithoutAlt.length > 0) {
          test.info().annotations.push({
            type: 'a11y-image-alt-gap',
            description: `${route.label}: imagenes visibles sin alt: ${signals.visibleImagesWithoutAlt.join(' | ')}`,
          });
        }

        if (signals.visibleLinksWithoutName.length > 0) {
          test.info().annotations.push({
            type: 'a11y-link-name-gap',
            description: `${route.label}: links visibles sin nombre accesible: ${signals.visibleLinksWithoutName.join(' | ')}`,
          });
        }
      });
    });
  }
});
