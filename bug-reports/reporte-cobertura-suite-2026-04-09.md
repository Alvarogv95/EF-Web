# Reporte de Cobertura de Suite - EnviaFlores

**Fecha:** 9 de abril de 2026  
**Repositorio:** `QA---EnviaFlores`  
**Ambiente objetivo principal:** QA (`https://ef-storefront-web-qa.enviaflores.com`)

## 1) Resumen Ejecutivo

La suite actual tiene buena amplitud funcional, con fuerte orientación a contratos de API y smoke UI.  
El mayor riesgo hoy no es falta de casos, sino **estabilidad de ejecución E2E/UI** en flujos de checkout y carrito bajo carga multi-browser.

## 2) Cobertura Cuantitativa Actual

Fuente de conteo: `npx playwright test --list --project=chromium` (casos base, sin multiplicar por browser).

- **Specs totales:** 63 archivos
- **Casos base totales:** 233
- **Matriz multi-browser configurada:** Chromium + Firefox + WebKit
- **Casos efectivos por corrida completa (233 x 3):** 699

| Suite | Specs | Casos base | % del total base |
|---|---:|---:|---:|
| API | 21 | 148 | 63.5% |
| Smoke | 26 | 68 | 29.2% |
| Regression | 15 | 16 | 6.9% |
| Utilities | 1 | 1 | 0.4% |
| **Total** | **63** | **233** | **100%** |

## 3) Estado de Ejecución (última corrida completa local registrada)

Referencia: corrida full local de 699 tests.

- **Passed:** 497
- **Failed:** 116
- **Skipped:** 6
- **Did not run:** 80
- **Pass rate global:** 71.1%

Lectura rápida:
- Cobertura existe y es amplia.
- La confiabilidad actual de regresión completa está limitada por inestabilidad en checkout/carrito y timeouts de navegación en UI.

## 4) Flujos Considerados Actualmente (en la suite)

### 4.1 Flujos cubiertos (funcionalmente contemplados)

| Dominio | Flujo | Estado actual | Evidencia (specs) |
|---|---|---|---|
| Auth | Login correcto/incorrecto, logout, recuperación | Cubierto | `smoke/login.spec.js`, `smoke/login-invalid-credentials.spec.js`, `smoke/logout.spec.js`, `smoke/forgot-password.spec.js`, `api/login-*.spec.js` |
| Shipping | Selector estado/ciudad/fecha y guardas de continuidad | Cubierto | `smoke/shipping-selector.spec.js`, `smoke/shipping-guards-and-persistence.spec.js` |
| Catálogo | Navegación home/megamenu, filtros, ordenamientos, búsqueda y no-results | Cubierto | `smoke/home-navigation.spec.js`, `smoke/megamenu.spec.js`, `smoke/catalog-filters.spec.js`, `smoke/search.spec.js`, `smoke/search-no-results.spec.js` |
| Localización | Cambio de ciudad en sesión y validaciones asociadas | Cubierto | `smoke/city-change.spec.js`, `regression/city-change-cart-behavior.spec.js` |
| PDP | Visualización de PDP y agregar a carrito | Cubierto | `smoke/product-details.spec.js` |
| Carrito | Carrito secundario/principal, cantidades, remoción, persistencia | Cubierto | `smoke/secondary-cart.spec.js`, `smoke/main-cart.spec.js`, `smoke/cart-quantity.spec.js`, `smoke/cart-session-persistence.spec.js`, `smoke/secondary-cart-removal.spec.js` |
| Checkout | Contrato de entrada a checkout y persistencia tras refresh | Parcial (inestable) | `smoke/checkout.spec.js`, `regression/checkout-entry-contract.spec.js`, `regression/checkout-refresh-persistence.spec.js` |
| Pagos OXXO | Confirmación, no doble compra, post-compra en pedidos | Parcial (inestable) | `regression/oxxo-confirmation-contract.spec.js`, `regression/oxxo-no-double-purchase.spec.js`, `regression/oxxo-post-purchase-orders.spec.js` |
| Cupón | Cupón inválido y contrato de totales con OXXO | Parcial (inestable) | `regression/cart-coupon.spec.js`, `regression/coupon-oxxo-totals-contract.spec.js` |
| Direcciones | Contrato CRUD desde checkout | Parcial (inestable) | `regression/address-crud-checkout.spec.js` |
| API Contratos | Auth, catálogo, producto, carrito, checkout, estado/ciudad, health | Cubierto | `tests/api/*.spec.js` |

### 4.2 Flujos ya contemplados pero pendientes de estabilización

1. Entrada robusta `shoppingcart -> checkout` en todos los navegadores.
2. Flujo OXXO E2E con confirmación consistente de referencia/monto/fecha/horario.
3. CRUD de direcciones dentro de checkout sin timeouts intermitentes.
4. Flujos multi-producto de carrito (suma de subtotal y remoción) en WebKit/Firefox.
5. Navegación inicial (`page.goto('/')`) en specs sensibles a latencia.

## 5) Flujos Pendientes por Crear (Backlog recomendado)

Prioridad propuesta orientada a impacto comercial y señal de regresión:

### P0 (alto impacto negocio)

1. **Happy path OXXO estabilizado de punta a punta**  
   Spec sugerido: `tests/regression/checkout-oxxo-happy-path.spec.js`
2. **Cupón válido + OXXO con contrato de totales antes/después de compra**  
   Spec sugerido: `tests/regression/cart-valid-coupon-oxxo.spec.js`
3. **Detalle de pedido post-compra OXXO (desde Mis pedidos)**  
   Spec sugerido: `tests/regression/order-detail-after-oxxo.spec.js`

### P1 (alto valor para continuidad operativa)

4. **Merge de carrito invitado al iniciar sesión**  
   Spec sugerido: `tests/smoke/guest-cart-merge-on-login.spec.js`
5. **PDP con variantes/personalización/adicionales y recalculo correcto**  
   Spec sugerido: `tests/smoke/pdp-variants-additionals.spec.js`
6. **Guardas de no disponibilidad / sin inventario**  
   Spec sugerido: `tests/smoke/out-of-stock-guard.spec.js`
7. **Upsell aceptado en carrito con impacto en resumen/totales**  
   Spec sugerido: `tests/regression/cart-upsell-impact.spec.js`

### P2 (sanity defensivo adicional)

8. **Contrato de handoff analytics mínimo en checkout (eventos clave)**  
   Spec sugerido: `tests/regression/checkout-analytics-contract.spec.js`
9. **Contrato de links/landings comerciales de home (banners/CTA principales)**  
   Spec sugerido: `tests/smoke/home-commercial-cta-contract.spec.js`
10. **Contrato API de órdenes (listado + detalle) post compra**  
    Spec sugerido: `tests/api/orders-list-detail.spec.js`

## 6) Recomendación de Uso para Pipeline

- Pipeline principal de confianza diaria: **`smoke + api` en Chromium**.
- Pipeline de regresión ampliada: `regression` nocturno o por release, con monitoreo de flaky.
- Separar reporte en dos KPIs:
  - **Cobertura nominal:** qué flujos existen en specs.
  - **Cobertura efectiva:** qué porcentaje pasa de forma confiable por browser.

## 7) Conclusión

Actualmente, la suite **sí cubre los flujos críticos base del storefront**, especialmente en API y smoke UI.  
El siguiente salto de calidad está en:

1. estabilizar checkout/carrito en multi-browser, y  
2. cerrar los pendientes P0 de compra OXXO y post-compra para convertir la suite en una regresión comercial más confiable.
