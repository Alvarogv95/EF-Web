# BUG QA: Intermitencia al avanzar de `shoppingcart` a `checkout`

**Ambiente:** `https://ef-storefront-web-qa.enviaflores.com`  
**Fecha:** 2026-03-30  
**Severidad:** Alta (bloquea el cierre de compra en automatización y de forma intermitente en QA)

## Resumen

El flujo `shoppingcart -> Continuar con la compra` presenta comportamiento intermitente:

- En algunos intentos/manuales, sí navega a checkout.
- En otras ejecuciones (automatizadas y reproducibles), no navega, permanece en `/shoppingcart` y se registra evento en Sentry.

## Comportamiento observado (corrida más reciente)

Se ejecutó el flujo comercial autenticado sin resolver fecha desde carrito (fecha ya seleccionada en home).

**Señales capturadas en el click de `Continuar con la compra`:**

- `checkoutUiDetected: false`
- `checkoutTitleVisible: false` (`Proceso de compra`)
- `checkoutPhoneStepVisible: false` (`Confirma tu teléfono`)
- `dateDialogHandled: false` (no pidió fecha en carrito)
- `navigatedToCheckout: false`
- `currentUrl: https://ef-storefront-web-qa.enviaflores.com/shoppingcart`

## Red relevante durante el intento de navegación

```text
GET  /api/v1/megamenu?store=florerias-nuevo-leon&city=monterrey      200
GET  /api/shopping-cart/additionals?display_type=ShoppingCart...      200
POST https://sentry.uxmal.tech/api/7/envelope/...                     200
```

No se detectó navegación efectiva a `/checkout` ni render de UI de checkout.

## Pasos de reproducción sugeridos

1. Ir a home QA.
2. Iniciar sesión con usuario válido.
3. Seleccionar envío: `Nuevo León` / `Monterrey` / `Mañana`.
4. Click en `Ver regalos`.
5. Abrir producto, agregar al carrito, ir a carrito.
6. En `/shoppingcart`, click en `Continuar con la compra`.
7. Verificar si:
   - cambia URL a `/checkout`, o
   - aparece UI de checkout (`Proceso de compra`, `Confirma tu teléfono`).

## Resultado esperado

- Navegar y renderizar checkout (por URL `/checkout` y/o por UI de checkout visible).

## Resultado actual

- Intermitente: en algunos intentos se queda en `/shoppingcart` sin UI de checkout.

## Nota para dev

Dado que también hay eventos a Sentry en el mismo momento del click, conviene revisar:

- error exacto del frontend en `sentry.javascript.nuxt`,
- guardas/middleware de navegación a checkout,
- condiciones de sesión/estado de envío requeridas por el handler de `Continuar con la compra`.
