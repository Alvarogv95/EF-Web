# BUG: "Continuar con la compra" no navega a /checkout en QA

**Ambiente:** QA — https://ef-storefront-web-qa.enviaflores.com
**Severidad:** Alta — bloquea el flujo de compra completo
**Detectado por:** Automatización E2E (Playwright)
**Fecha:** 2026-03-25
**Reportado por:** QA Automation

---

## Descripción

Al hacer click en el botón **"Continuar con la compra"** desde `/shoppingcart`, el navegador **no navega a `/checkout`**. Se queda en la misma página sin mostrar error visible al usuario. El storefront registra un error en Sentry al momento del click.

---

## Pasos para reproducir

1. Entrar a https://ef-storefront-web-qa.enviaflores.com
2. Iniciar sesión con una cuenta válida
3. Seleccionar **Nuevo León → Monterrey → Mañana**
4. Click en **"Ver regalos"**
5. Ir a la categoría **"Flores y plantas"**
6. Abrir cualquier producto
7. Click en **"Agregar al carrito"**
8. En el modal, click en **"Ir al carrito"**
9. Ya en `/shoppingcart`, click en **"Continuar con la compra"**

**Resultado esperado:** El navegador navega a `/checkout` y muestra el proceso de compra.

**Resultado actual:** El navegador permanece en `/shoppingcart`. No hay navegación, no aparece modal de fecha, y no se muestra error visible al usuario.

---

## Evidencia técnica (capturada por automatización)

### Señales del click en "Continuar con la compra"

| Señal | Valor | Interpretación |
|---|---|---|
| `navigatedToCheckout` | `false` | No hubo navegación a /checkout |
| `dateDialogHandled` | `false` | No apareció modal de fecha |
| `stayedInShoppingCart` | `true` | El browser se quedó en /shoppingcart |
| `relevantNetworkResponses` | `[]` | Ninguna llamada a API de checkout |

### Actividad de red durante el click

La **única** petición de red detectada fue un **POST a Sentry** (error tracking):

```
POST https://sentry.uxmal.tech/api/7/envelope/
     ?sentry_version=7
     &sentry_client=sentry.javascript.nuxt%2F9.47.1
Status: 200
```

Esto confirma que el storefront **lanza una excepción JavaScript** al intentar navegar al checkout. El error queda registrado en Sentry pero no se muestra al usuario.

### Consistencia

El comportamiento se reproduce de manera **consistente** en 3 intentos consecutivos (+ 2 retries automáticos por intento = 9 ejecuciones totales), todos con el mismo resultado.

---

## Impacto

- **Usuario final:** No puede completar ninguna compra en el ambiente de QA
- **QA Automation:** El flujo comercial E2E no puede validar el checkout ni los pasos posteriores (teléfono, dirección, horario, dedicatoria, pago)
- **Regresión:** Cualquier cambio futuro en el checkout no puede ser validado hasta que este bug se resuelva

---

## Información adicional

- **Framework de automatización:** Playwright (JavaScript)
- **Browser:** Chromium (headless, CI)
- **Duración promedio del test:** ~52 segundos
- **El flujo funciona correctamente hasta el paso 8** (carrito validado con producto, precio, fecha y resumen)
- **El botón "Continuar con la compra" SÍ está visible y habilitado** — el problema es el handler del click, no el renderizado del botón

---

## Sugerencia para desarrollo

1. Revisar los logs de **Sentry** (proyecto `sentry.javascript.nuxt`) para identificar la excepción exacta que se lanza al hacer click en "Continuar con la compra"
2. Verificar si el **Vue Router guard** o middleware de `/checkout` está rechazando la navegación
3. Comparar el comportamiento con el ambiente de **producción** donde el checkout sí funciona
