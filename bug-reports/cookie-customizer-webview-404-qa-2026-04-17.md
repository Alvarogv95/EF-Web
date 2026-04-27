# Bug Report - Cookie Customizer webview hidrata en 404 en QA

**Fecha:** 17 de abril de 2026  
**Ambiente:** QA  
**Base URL:** `https://ef-storefront-web-qa.enviaflores.com`

## Resumen

La ruta `cookie-customizer` del storefront responde HTML inicial con `200`, pero al hidratar en navegador termina renderizando la pantalla hard-error del sitio:

- `Esta página no existe`

Esto impide dejar activo un smoke funcional estable para:

- `/webview/cookie-customizer`

## Ruta afectada

`/webview/cookie-customizer?product_sku=<SKU>&persistent_customization=false`

## Evidencia principal

### Caso reproducido más claro

SKU probado:

- `19066`

URL:

- `https://ef-storefront-web-qa.enviaflores.com/webview/cookie-customizer?product_sku=19066&persistent_customization=false`

Resultado observado:

- respuesta inicial de navegación: `200`
- render final en browser: página 404 del storefront
- no aparece botón `Guardar`

## Comportamiento comparativo útil

Con el mismo SKU `19066`:

- `text-customizer` sí renderiza correctamente
- `image-customizer` sí renderiza correctamente
- `cookie-customizer` termina en 404

Esto sugiere que el problema no es el SKU base por sí solo, sino la resolución/routing de la ruta `cookie-customizer` en QA.

## SKUs probados adicionalmente

Se probaron también estos SKUs sin encontrar uno funcional para `cookie-customizer`:

- `001`
- `6155`
- `24741`
- `2839`
- `4453`
- `5565`
- `9908`
- `9181`
- `13749`
- `7776-P`
- `11595-P`
- `17020-P`
- `20003-P`
- `21931-P`
- `9266-P`
- `9267-P`
- `17956-P`
- `22183-P`
- `23619-P`

En todos esos casos, la ruta terminó mostrando la pantalla:

- `Esta página no existe`

## Pasos para reproducir

1. Abrir QA.
2. Navegar a:
   `/webview/cookie-customizer?product_sku=19066&persistent_customization=false`
3. Esperar a que termine la carga/hidratación del frontend.

## Resultado actual

- La página termina en hard-error 404 del storefront.
- No se renderiza shell usable del customizer.
- No se puede validar acción crítica como `Guardar`.

## Resultado esperado

- La ruta debería renderizar el shell del cookie customizer.
- Debe existir al menos un elemento crítico visible del flujo, por ejemplo:
  - botón `Guardar`
  - formulario/configurador
  - área principal del customizer

## Impacto en automatización

- No es seguro dejar esta ruta como smoke activo obligatorio en CI.
- El smoke de `cookie-customizer` se mantiene condicionado a un SKU válido confirmado:
  - `WEBVIEW_COOKIE_PRODUCT_SKU`

Mientras no exista un SKU/ruta funcional en QA, ejecutar ese smoke como obligatorio generaría falsos rojos del pipeline.

## Evidencia de ejecución

Corridas relacionadas:

```bash
npx playwright test tests/smoke/site/webview-routes.spec.js --project=chromium
WEBVIEW_PRODUCT_SKU=19066 npx playwright test tests/smoke/site/webview-routes.spec.js --project=chromium
```

Resultado observado con `WEBVIEW_PRODUCT_SKU=19066`:

- `paypal capture`: passed
- `text-customizer`: passed
- `image-customizer`: passed
- `cookie-customizer`: failed por hard-error 404

## Recomendación

Validar con frontend/backend alguno de estos puntos:

1. Si `cookie-customizer` requiere un SKU especial distinto a los customizers de texto/imagen.
2. Si la ruta está deshabilitada o incompleta en QA.
3. Si existe una validación faltante en query params o en la resolución del producto.
4. Si el SSR responde `200` pero el cliente redirige/hidrata erróneamente a 404.
