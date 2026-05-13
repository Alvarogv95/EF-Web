# QA---EnviaFlores

Framework de automatización con Playwright del sitio Web EnviaFlores.

## Requisitos

- Node.js 20+
- Dependencias instaladas con `npm install`

## Configuración

1. Copia `.env.example` al archivo del ambiente que vayas a usar.
2. Define al menos `BASE_URL`.
3. Para los smokes de login/API agrega también las variables opcionales correspondientes.

Variables principales:

- `BASE_URL`: URL base del storefront.
- `CATALOG_PATH`: ruta relativa del catálogo estable para smoke.
- `EF_USER` / `EF_PASS`: credenciales de UI para login smoke.
- `API_LOGIN_URL`, `API_LOGIN_EMAIL`, `API_LOGIN_PASSWORD`: datos para login API.
- `HEALTHCHECK_PATH`: endpoint relativo para el smoke de health.
- `RUN_ORDER_CANCEL_CONTRACT=true`: habilita manualmente el spec destructivo que crea y cancela un pedido OXXO real.
- `RUN_DESTRUCTIVE=true`: habilita manualmente specs destructivos cuando aplique.

## Scripts

- `npm test`: corre toda la suite.
- `npm run test:smoke`: corre smokes en todos los browsers configurados.
- `npm run test:smoke:chromium`: corre smokes solo en Chromium.
- `npm run test:api`: corre pruebas de API en Chromium.
- `npm run test:shipping`: corre el smoke del selector de envío.
- `npm run report`: abre el reporte HTML de Playwright.

## Estructura de specs

Los specs se organizan por `suite/flujo` para mantener mejor trazabilidad funcional.

Ejemplos:

- `tests/smoke/auth`
- `tests/smoke/catalog`
- `tests/smoke/shopping-cart`
- `tests/smoke/checkout`
- `tests/regression/checkout`
- `tests/regression/purchase`
- `tests/api/shopping-cart`
- `tests/api/catalog`

La convención recomendada para nuevos specs es:

- primero la suite: `api`, `smoke`, `regression`, `utilities`
- después el flujo o dominio funcional: `auth`, `catalog`, `shopping-cart`, `checkout`, `purchase`, `location`, `site`, etc.

## Alcance inicial recomendado

- Selector de envío
- Login UI
- Carrito secundario
- Carrito principal
- Entrada a checkout

## Notas

- Los smokes de login y API se saltan automáticamente si faltan variables de entorno.
- El framework toma `QA` como ambiente base mediante `.env.qa`, pero puede apuntar a cualquier ambiente si cambias `BASE_URL`.
