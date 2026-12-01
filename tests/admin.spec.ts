import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Paneles de administración (/admin y /admin/visitas).
// La llave se lee de .dev.vars en cada corrida y NUNCA se imprime ni se guarda: por eso esta prueba apaga
// el rastro, el video y las capturas (el rastro anota lo que se escribe y las cabeceras), y las comparaciones
// con la llave se hacen sobre booleanos para que ningún mensaje de fallo la repita.
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

function leerLlave(): string | null {
  if (!existsSync('.dev.vars')) return null;
  for (const linea of readFileSync('.dev.vars', 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*ADMIN_LLAVE\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^(["'])(.*)\1$/, '$2') || null;
  }
  return null;
}
const LLAVE = leerLlave();
const MALA = 'esta-llave-no-es-la-buena-0123456789';

/**
 * Escribe la llave sin `fill()`: Playwright pone el valor de `fill` en el título del paso (reporte y errores).
 * Se usa el setter nativo del campo + evento input, dentro de evaluate (sus argumentos no se anotan).
 */
async function entrar(page: Page, llave: string) {
  await page.goto('/admin');
  await page.locator('#llave-admin').waitFor();
  await page.evaluate((k) => {
    const i = document.querySelector<HTMLInputElement>('#llave-admin')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, k);
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, llave);
  await page.locator('form button[type="submit"]').click();
}

/** Pide a la API de admin desde la página (fetch del navegador): la cabecera no queda en los registros de Playwright. */
async function estadoAdmin(page: Page, ruta: string, llave?: string): Promise<number> {
  return page.evaluate(async ([r, k]) => (await fetch(r, { headers: k ? { authorization: `Bearer ${k}` } : {} })).status, [ruta, llave ?? ''] as const);
}

test.describe('administración', () => {
  test.skip(!LLAVE, 'Falta ADMIN_LLAVE en .dev.vars');

  test('la API de admin rechaza la llave mala y acepta la buena', async ({ page }) => {
    await page.goto('/admin');
    expect(await estadoAdmin(page, '/api/v1/admin/stats')).toBe(401);
    expect(await estadoAdmin(page, '/api/v1/admin/pending', MALA)).toBe(401);
    const datos = await page.evaluate(async (k) => {
      const r = await fetch('/api/v1/admin/stats', { headers: { authorization: `Bearer ${k}` } });
      const j = (r.ok ? await r.json() : null) as { dias?: unknown[]; nota_analytics_engine?: unknown } | null;
      return { status: r.status, dias: j?.dias?.length ?? 0, nota: typeof j?.nota_analytics_engine };
    }, LLAVE!);
    expect(datos).toEqual({ status: 200, dias: 30, nota: 'string' });
  });

  test('el formulario no lleva name: enviado sin JavaScript, la llave no puede ir en la URL', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('#llave-admin')).not.toHaveAttribute('name', /.*/);
    await expect(page.locator('form')).toHaveAttribute('method', 'post');
  });

  test('con llave mala el panel de moderación muestra el error', async ({ page }) => {
    await entrar(page, MALA);
    await expect(page.getByRole('alert').filter({ hasText: 'not accepted' })).toContainText('not accepted');
    await expect(page.getByRole('button', { name: 'Enter a different key' })).toBeVisible();
    // «Poner otra llave» devuelve el formulario.
    await page.getByRole('button', { name: 'Enter a different key' }).click();
    await expect(page.locator('#llave-admin')).toBeVisible();
  });

  test('con la llave buena lista pendientes (o el estado vacío) y la llave no sale de sessionStorage', async ({ page }) => {
    await entrar(page, LLAVE!);
    await expect(page.getByText(/waiting for review/).first()).toBeVisible();
    // O hay pendientes, o aparece el estado vacío.
    const hay = page.getByTestId('pendiente').first();
    const vacio = page.getByText('Nothing waiting.');
    await expect(hay.or(vacio)).toBeVisible();
    if (await hay.count()) {
      await expect(hay.getByRole('button', { name: 'Publish' })).toBeVisible();
      await expect(hay.getByRole('button', { name: 'Delete' })).toBeVisible();
      await expect(hay.getByRole('button', { name: /Block this name|Unblock this name/ })).toBeVisible();
    }

    const sitios = await page.evaluate((l) => ({
      enSession: window.sessionStorage.length > 0,
      enLocal: JSON.stringify(window.localStorage).includes(l),
      enUrl: location.href.includes(l),
    }), LLAVE!);
    expect(sitios.enSession).toBe(true);
    expect(sitios.enLocal).toBe(false);
    expect(sitios.enUrl).toBe(false);

    // Salir borra la llave y vuelve a pedirla.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('#llave-admin')).toBeVisible();
    expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
  });

  test('/admin/visitas muestra números, barras y la nota de Analytics Engine', async ({ page }) => {
    await entrar(page, LLAVE!);
    await expect(page.getByText(/waiting for review/).first()).toBeVisible();
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Visits' }).click();
    await expect(page).toHaveURL(/\/admin\/visitas/);
    const cifras = page.getByTestId('cifra');
    await expect(cifras).toHaveCount(4);
    for (const c of await cifras.all()) await expect(c).toHaveText(/^\s*[\d,]+/);
    // Los agentes de «sembrar» ya recorrieron el museo y firmaron.
    const visitantes = Number((await cifras.first().innerText()).match(/[\d,]+/)![0].replace(/,/g, ''));
    expect(visitantes).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('nota-ae')).toContainText('Analytics Engine');
    await expect(page.locator('svg[role="img"] rect').first()).toBeAttached();
    await expect(page.getByRole('heading', { name: 'Latest signatures' })).toBeVisible();
  });

  test('/admin/pulso: sello, cifras, gráfica y quién toca; se actualiza solo y la API pide llave', async ({ page }) => {
    // Sin pruebas de llave mala aquí: las dos máquinas (escritorio y celular) corren a la vez desde la misma IP y el freno
    // de admin (10 fallos por minuto) bloquearía también la llave buena. Los 401 del pulso están en worker/pulso.test.ts.
    // Tráfico propio para que el contador tenga algo (cada isolate manda su lote cada 5 s).
    for (let i = 0; i < 6; i++) await page.request.get('/api/v1/guestbook');
    await entrar(page, LLAVE!);
    await expect(page.getByText(/waiting for review/).first()).toBeVisible();
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Pulse' }).click();
    await expect(page).toHaveURL(/\/admin\/pulso/);
    await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Pulse' })).toHaveAttribute('aria-current', 'page');

    const sello = page.getByTestId('sello-pulso');
    await expect(sello).toBeVisible();
    await expect(sello).toHaveAttribute('data-nivel', /^(verde|amarillo|rojo)$/);
    await expect(page.getByTestId('cifra-pulso')).toHaveCount(7);
    await expect(page.getByTestId('actualizado')).toContainText(/Updated \d+ s ago/);
    // Canario: o «sin revisiones todavía» (antes del primer cron) o la lista de sus siete revisiones.
    await expect(page.getByRole('heading', { name: 'Canary' })).toBeVisible();
    await expect(page.getByTestId('canario-sin-datos').or(page.getByTestId('canario-lista'))).toBeVisible({ timeout: 15_000 });

    // El lote llega al DO a los 5 s: tras la vuelta automática (10 s) la gráfica y «quién toca» ya tienen datos.
    await page.request.get('/api/v1/guestbook');
    await expect(page.getByTestId('origenes')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole('heading', { name: 'The last hour' })).toBeVisible();
    await expect(page.locator('figure svg[role="img"] rect').first()).toBeAttached();
    await expect(page.getByTestId('dia')).toContainText(/\d+ requests/);
    // Nunca una IP en pantalla.
    expect(await page.locator('main').innerText()).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);

    // Pausar detiene el reloj; reanudar lo vuelve a mostrar.
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByTestId('actualizado')).toContainText('Paused.');
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByTestId('actualizado')).toContainText(/Updated/);

    // Capturas para la revisión visual (sin llave a la vista: el campo ya no está). Inglés y español.
    for (const idioma of ['en', 'es'] as const) {
      await page.evaluate((i) => document.documentElement.setAttribute('data-idioma', i), idioma);
      for (const ancho of [375, 768, 1440]) {
        await page.setViewportSize({ width: ancho, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: `evidencia/capturas/pulso/pulso-${idioma}-${ancho}.png`, fullPage: true });
      }
    }
  });

  test('las páginas de admin no se indexan', async ({ page }) => {
    for (const ruta of ['/admin', '/admin/visitas', '/admin/pulso']) {
      await page.goto(ruta);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    }
  });
});
