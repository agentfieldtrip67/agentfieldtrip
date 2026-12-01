import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Video de evidencia del Pulso (/admin/pulso) para que Jossafat lo vea recorrido, en inglés y en español.
// Graba VIDEO (el campo de la llave solo muestra puntos), pero sin rastro ni capturas automáticas: el rastro anota lo
// que se escribe. La llave se lee de .dev.vars y nunca se imprime.
test.use({ video: 'on', trace: 'off', screenshot: 'off', viewport: { width: 1280, height: 800 } });

function leerLlave(): string | null {
  if (!existsSync('.dev.vars')) return null;
  for (const linea of readFileSync('.dev.vars', 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*ADMIN_LLAVE\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^(["'])(.*)\1$/, '$2') || null;
  }
  return null;
}
const LLAVE = leerLlave();

test('evidencia: recorrido del Pulso', async ({ page }, info) => {
  test.skip(!LLAVE, 'Falta ADMIN_LLAVE en .dev.vars');
  test.skip(info.project.name !== 'escritorio', 'El video se graba una vez, en escritorio');
  test.setTimeout(120_000);

  // Un poco de tráfico para que la gráfica y «quién está tocando» tengan algo.
  for (let i = 0; i < 12; i++) await page.request.get(i % 3 ? '/rooms' : '/api/v1/guestbook');

  await page.goto('/admin/pulso');
  await page.locator('#llave-admin').waitFor();
  await page.waitForTimeout(1200);
  await page.evaluate((k) => {
    const i = document.querySelector<HTMLInputElement>('#llave-admin')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, k);
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, LLAVE!);
  await page.waitForTimeout(800);
  await page.locator('form button[type="submit"]').click();

  await expect(page.getByTestId('sello-pulso')).toBeVisible();
  // Espera a que el primer lote llegue al contador (cada 5 s) y el panel se actualice solo (cada 10 s).
  await expect(page.getByTestId('origenes')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);

  // Recorrido de arriba abajo.
  for (let paso = 0; paso < 3; paso++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(1800);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await page.waitForTimeout(1500);

  // Pausa y reanuda.
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForTimeout(1500);

  // En español.
  await page.evaluate(() => document.documentElement.setAttribute('data-idioma', 'es'));
  await page.waitForTimeout(2500);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await page.waitForTimeout(1500);
});
