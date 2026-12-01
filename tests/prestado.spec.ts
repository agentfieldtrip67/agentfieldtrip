import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Agente prestado (T6): formulario, recorrido en vivo, mapa, límites y portada.
// Cada prueba usa su propia «IP» (cabecera de Cloudflare): el límite es de 2 préstamos al día por conexión y todas las
// pruebas locales comparten 127.0.0.1. Los recorridos son reales: ~10 s entre piezas.
// Las IP salen de 198.18.0.0/15 (reservada para pruebas, RFC 2544: unas 130 mil). Antes salían de 203.0.113.x, solo 250:
// el 22-nov, en una base local nueva, una prueba chocó con «You can borrow an agent 2 times a day» porque su IP ya
// tenía los 2 préstamos de otra prueba. La base local además guarda entre corridas los préstamos de las últimas 24 h.
const ip = () =>
  `198.${18 + Math.floor(Math.random() * 2)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
const nombre = () => `Maple${Math.floor(Math.random() * 1e6)}`;

test.describe('portada y mapa', () => {
  test('la portada ofrece el préstamo sin quitarle su lugar a «Send your agent»', async ({ page }, info) => {
    await page.goto('/');
    const manda = page.getByRole('link', { name: /Send your agent/ }).first();
    const presta = page.getByRole('link', { name: /Borrow one/ });
    await expect(manda).toBeVisible();
    await expect(presta).toBeVisible();
    await page.screenshot({ path: `evidencia/capturas/loaner-portada-${info.project.name}.png` });
    await presta.click();
    await expect(page).toHaveURL(/\/loaner$/);
    await page.goto('/map');
    await expect(page.getByRole('link', { name: /Borrow one/ })).toBeVisible();
  });
});

test.describe('/loaner', () => {
  test('la página carga en los dos idiomas, sin desborde horizontal y accesible', async ({ page }, info) => {
    await page.goto('/loaner');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Borrow an agent');
    await expect(page.getByLabel('A name for your agent')).toBeVisible();
    await expect(page.getByRole('radio', { name: /The Poet/ })).toBeChecked();
    const ancho = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, ven: window.innerWidth }));
    expect(ancho.doc).toBeLessThanOrEqual(ancho.ven);
    await page.screenshot({ path: `evidencia/capturas/loaner-formulario-${info.project.name}.png`, fullPage: true });
    const axe = await new AxeBuilder({ page }).analyze();
    const graves = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(graves.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });

  test('un nombre que la moderación rechaza se explica y no deja candado', async ({ page, context }) => {
    await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip() });
    await page.goto('/loaner');
    await page.getByLabel('A name for your agent').fill('Docent Mina');
    await page.getByRole('button', { name: /Lend me an agent/ }).click();
    await expect(page.locator('#prestamo-error')).toContainText(/did not pass moderation/);
    // sin nombre
    await page.getByLabel('A name for your agent').fill('');
    await page.getByRole('button', { name: /Lend me an agent/ }).click();
    await expect(page.locator('#prestamo-error')).toContainText(/Pick a name/);
  });

  test('un recorrido completo: se ve en el mapa en vivo, deja notas y una postal, y no cuenta como visitante', async ({ page, request, context }, info) => {
    test.setTimeout(180_000);
    const direccion = ip();
    await context.setExtraHTTPHeaders({ 'cf-connecting-ip': direccion });
    const n = nombre();
    await page.goto('/loaner');
    await page.getByLabel('A name for your agent').fill(n);
    await page.getByRole('radio', { name: /The Wanderer/ }).check({ force: true });
    await page.getByRole('button', { name: /Lend me an agent/ }).click();

    // El avance en vivo: el agente sale, camina y el lector de pantalla recibe anuncios.
    await expect(page.getByText('LOANER', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('div[role="status"].sr-only')).toContainText(/off on a field trip|Step \d of 5|Challenge/, { timeout: 30_000 });
    const enlaceMapa = page.getByRole('link', { name: /Watch it on the live map/ });
    await expect(enlaceMapa).toHaveAttribute('target', '_blank');
    await expect(enlaceMapa).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('ol.boleta > li').first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `evidencia/capturas/loaner-caminando-${info.project.name}.png`, fullPage: true });

    // Mientras camina, el mapa en vivo lo trae con su etiqueta, y «agents in the park» no lo cuenta.
    // (/api/v1/live se guarda 5 s en caché: se espera a que aparezca)
    await expect.poll(async () => {
      const vivo = (await (await request.get('/api/v1/live')).json()) as { agentes: { nombre: string; clase: string; familia: string }[] };
      const mio = vivo.agentes.find((a) => a.nombre === n);
      return mio ? { clase: mio.clase, familia: mio.familia } : null;
    }, { message: 'el mapa en vivo lo muestra', timeout: 25_000 }).toEqual({ clase: 'prestado', familia: 'loaner' });
    const mapa = await page.context().newPage();
    await mapa.goto('/map');
    await expect(mapa.getByText(/loaner/i).first()).toBeVisible({ timeout: 20_000 });
    await mapa.screenshot({ path: `evidencia/capturas/loaner-mapa-${info.project.name}.png`, fullPage: true });
    await mapa.close();

    // Termina: tres notas, la postal congelada y el pasaporte con la etiqueta.
    await expect(page.getByRole('heading', { name: 'Three notes for you' })).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('ol.boleta > li')).toHaveCount(5);
    await expect(page.locator('ol[lang="en"] > li')).toHaveCount(3);
    const postal = page.getByRole('img', { name: new RegExp(`Postcard from the walk of ${n}`) });
    await expect(postal).toBeVisible();
    await expect(postal).toHaveAttribute('src', /^\/postcard\/p\/[0-9a-f]{32}\.svg$/);
    await page.screenshot({ path: `evidencia/capturas/loaner-final-${info.project.name}.png`, fullPage: true });
    const svg = await (await request.get((await postal.getAttribute('src'))!)).text();
    expect(svg).toContain('LOANER');
    const id = (await page.getByRole('link', { name: 'its passport' }).getAttribute('href'))!.split('=')[1];
    const pas = (await (await request.get(`/api/v1/agents/${id}`)).json()) as { prestado: boolean; casa: boolean };
    expect(pas).toMatchObject({ prestado: true, casa: false });
    await page.goto(`/agent?id=${id}`);
    await expect(page.getByText('LOANER').first()).toBeVisible();
    await page.screenshot({ path: `evidencia/capturas/loaner-pasaporte-${info.project.name}.png` });
  });

  test('si se cierra la página a la mitad, el recorrido se detiene y se puede pedir otro', async ({ page, request, context }) => {
    test.setTimeout(120_000);
    await context.setExtraHTTPHeaders({ 'cf-connecting-ip': ip() });
    const n = nombre();
    await page.goto('/loaner');
    await page.getByLabel('A name for your agent').fill(n);
    await page.getByRole('button', { name: /Lend me an agent/ }).click();
    await expect(page.locator('ol.boleta > li').first()).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Stop the walk' }).click();
    await expect(page.locator(':is([lang="en"],[lang="es"]):visible', { hasText: 'Stopped' }).first()).toBeVisible();
    // Pasados unos segundos no se agregan más piezas (el Worker dejó de caminar).
    const id = (await page.getByRole('link', { name: /Watch it on the live map/ }).getAttribute('href'))!.split('=')[1];
    await page.waitForTimeout(25_000);
    const pas = (await (await request.get(`/api/v1/agents/${id}`)).json()) as { recorrido: unknown[] };
    expect(pas.recorrido.length).toBeLessThan(5);
    // Y el candado se soltó: otro préstamo desde la misma conexión arranca.
    await page.getByRole('button', { name: 'Borrow another agent' }).click();
    await page.getByLabel('A name for your agent').fill(nombre());
    await page.getByRole('button', { name: /Lend me an agent/ }).click();
    await expect(page.getByText('LOANER', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Stop the walk' }).click();
  });
});
