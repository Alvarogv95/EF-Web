const { test, expect } = require('@playwright/test');
const { LoginPage } = require('../../../pages/login.page');

// Objetivo:
// Validar que el ciclo Login → Logout → Re-Login en la misma sesión de navegador
// funciona correctamente: cada transición deja la UI en el estado esperado y el
// segundo login no hereda artefactos del anterior (tokens stale, overlays, etc.).
// Validaciones clave:
// 1) Primer login — menú refleja "Hola".
// 2) Logout — menú vuelve al estado de invitado ("Iniciar sesión" visible).
// 3) Re-login — menú refleja "Hola" nuevamente sin errores.

test.describe('Auth — Logout y Re-Login en la misma sesión', () => {
    test.describe.configure({ mode: 'serial' });

    test('@regression login → logout → re-login cycle should leave UI in clean authenticated state', async ({ page }) => {
        test.setTimeout(120000);

        test.skip(
            !process.env.EF_USER || !process.env.EF_PASS,
            'Set EF_USER and EF_PASS to run logout-relogin regression.'
        );

        const loginPage = new LoginPage(page);
        const userMenuActivator = page.getByTestId('user-menu-activator');

        // ── Paso 1: Primer login ─────────────────────────────────────────────────
        await test.step('first login — validate authenticated state', async () => {
            await loginPage.login(process.env.EF_USER, process.env.EF_PASS);

            await expect(
                userMenuActivator,
                'User menu should greet the authenticated user after first login'
            ).toContainText(/hola/i, { timeout: 15000 });

            console.log('   ✅ Primer login exitoso — "Hola" visible en menú');
        });

        // ── Paso 2: Logout ───────────────────────────────────────────────────────
        await test.step('logout — validate guest session is restored', async () => {
            await loginPage.logout();
            await loginPage.expectGuestSession();

            // Asegurar que "Hola" ya no está en el activador
            const activatorText = await userMenuActivator.textContent().catch(() => '');
            expect(
                activatorText,
                'User menu activator should NOT show "Hola" after logout'
            ).not.toMatch(/hola/i);

            console.log('   ✅ Logout exitoso — sesión invitado restaurada');
        });

        // ── Paso 3: Re-Login ─────────────────────────────────────────────────────
        await test.step('re-login — validate authenticated state is restored cleanly', async () => {
            // Pequeña espera para que el SPA limpie cualquier estado reactivo pendiente
            await page.waitForTimeout(500);

            await loginPage.login(process.env.EF_USER, process.env.EF_PASS);

            await expect(
                userMenuActivator,
                'User menu should greet the authenticated user after re-login'
            ).toContainText(/hola/i, { timeout: 15000 });

            console.log('   ✅ Re-login exitoso — "Hola" visible en menú sin errores');
        });

        // ── Paso 4: Validar ausencia de errores visuales ─────────────────────────
        await test.step('validate no error dialogs or blocking overlays after re-login', async () => {
            // No debe haber ningún diálogo de error visible tras el ciclo completo
            const errorDialogVisible = await page
                .getByRole('dialog')
                .filter({ hasText: /error|no encontramos|algo salió mal/i })
                .isVisible({ timeout: 2000 })
                .catch(() => false);

            expect(
                errorDialogVisible,
                'No error dialog should be visible after a clean logout → re-login cycle'
            ).toBe(false);

            console.log('   ✅ Sin diálogos de error — ciclo login/logout/login limpio');
        });
    });

});
