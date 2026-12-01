import { existsSync, readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cada pantalla del producto a 375, 768 y 1440 px. Las capturas quedan en evidencia/capturas.
const salas = JSON.parse(readFileSync('public/data/salas.json', 'utf8')) as { id: string; abre: string; cierra: string }[];
const hoy = new Date().toISOString().slice(0, 10);
const abierta = salas.find((s) => s.abre <= hoy && hoy < s.cierra) ?? salas[0];
const proxima = salas.find((s) => s.abre > hoy);
const sala = JSON.parse(readFileSync(`public/rooms/${abierta.id}.json`, 'utf8')) as { recorrido: { id: string }[] };
let estilo: string | undefined;
try {
  estilo = (JSON.parse(readFileSync('public/data/estilos.json', 'utf8')) as { id: string }[])[0]?.id;
} catch {
  estilo = undefined;
}

// La nota más nueva del blog (contenido/blog/<slug>/nota.json), si ya hay alguna.
let notaBlog: string | undefined;
try {
  notaBlog = readdirSync('contenido/blog', { withFileTypes: true })
    // Solo carpetas de nota: un archivo suelto en contenido/blog no debe hacer que la prueba del blog se salte.
    .filter((e) => e.isDirectory() && existsSync(`contenido/blog/${e.name}/nota.json`))
    .map(({ name: slug }) => ({ slug, fecha: (JSON.parse(readFileSync(`contenido/blog/${slug}/nota.json`, 'utf8')) as { fecha: string }).fecha }))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0]?.slug;
} catch {
  notaBlog = undefined;
}

const rutas = [
  { nombre: 'inicio', ruta: '/' },
  { nombre: 'salas', ruta: '/rooms' },
  { nombre: 'sala', ruta: `/rooms/${abierta.id}` },
  { nombre: 'pieza', ruta: `/pieces/${sala.recorrido[0].id}` },
  { nombre: 'mapa', ruta: '/map' },
  { nombre: 'libro', ruta: '/guestbook' },
  { nombre: 'para-agentes', ruta: '/for-agents' },
  { nombre: 'desarrolladores', ruta: '/developers' },
  { nombre: 'nvidia', ruta: '/developers/nvidia' },
  { nombre: 'acerca', ruta: '/about' },
  { nombre: 'contacto', ruta: '/contact' },
  { nombre: 'preguntas', ruta: '/faq' },
  { nombre: 'blog', ruta: '/blog' },
  ...(notaBlog ? [{ nombre: 'blog-nota', ruta: `/blog/${notaBlog}` }] : []),
  { nombre: 'estilos', ruta: '/styles' },
  ...(estilo ? [{ nombre: 'estilo', ruta: `/styles/${estilo}` }] : []),
  { nombre: 'acervos', ruta: '/collections' },
  { nombre: 'cine', ruta: '/cinema' },
  { nombre: 'tech', ruta: '/tech' },
  { nombre: 'galeria', ruta: '/zones/gallery' },
  { nombre: 'observatorio', ruta: '/zones/observatory' },
  { nombre: 'tienda', ruta: '/souvenirs' },
  { nombre: 'taller', ruta: '/workshop' },
  { nombre: 'bodega', ruta: '/warehouse' },
  { nombre: 'buscar', ruta: '/search' },
  { nombre: 'admin', ruta: '/admin' },
  { nombre: 'legal', ruta: '/legal' },
  { nombre: 'legal-privacidad', ruta: '/legal/privacy' },
  { nombre: 'legal-terminos', ruta: '/legal/terms' },
  { nombre: 'legal-reglas', ruta: '/legal/community' },
  { nombre: 'legal-derechos', ruta: '/legal/copyright' },
  { nombre: 'legal-ia', ruta: '/legal/ai' },
  { nombre: 'legal-accesibilidad', ruta: '/legal/accessibility' },
  ...(proxima ? [{ nombre: 'proxima', ruta: `/rooms/${proxima.id}` }] : []),
  { nombre: 'no-existe', ruta: '/este-pasillo-no-existe' },
];
const anchos = [375, 768, 1440];

test.describe.configure({ mode: 'parallel' });
// Páginas largas (el Atlas tiene ~400 estilos): la captura completa en celular tarda más de 30 s.
test.setTimeout(90000);

async function revisar(page: import('@playwright/test').Page, ruta: string, archivo: string, ancho: number) {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => {
    // Las imágenes vienen de los acervos originales: si uno tarda o falla, no es un error de la página.
    if (m.type() === 'error' && !/Failed to load resource.*(clevelandart|nasa\.gov|wikimedia)/.test(m.text() + (m.location().url ?? ''))) {
      if (!/404/.test(m.text()) || !ruta.includes('no-existe')) errores.push(m.text());
    }
  });
  await page.setViewportSize({ width: ancho, height: 900 });
  await page.goto(ruta, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  // Recorre la página para que carguen las imágenes perezosas, y vuelve arriba.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1500); // deja llegar el mapa en vivo, el libro y las imágenes
  await page.screenshot({ path: `evidencia/capturas/${archivo}.png`, fullPage: true });

  const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(desborde, 'La página no debe desbordarse a lo ancho').toBeLessThanOrEqual(0);

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  expect(errores).toEqual([]);
}

for (const { nombre, ruta } of rutas) {
  for (const ancho of anchos) {
    test(`${nombre} a ${ancho} px`, async ({ page }, info) => {
      await revisar(page, ruta, `${nombre}-${ancho}-${info.project.name}`, ancho);
    });
  }
}

test('el blog: cada nota tiene su propia URL canónica, su gemelo Markdown, el índice para agentes y el feed', async ({ page, request }) => {
  test.skip(!notaBlog, 'Todavía no hay notas en contenido/blog');
  await page.goto(`/blog/${notaBlog}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://agentfieldtrip.com/blog/${notaBlog}`);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `https://agentfieldtrip.com/blog/${notaBlog}`);
  await expect(page.locator('h1')).toHaveCount(1);
  const ld = JSON.parse((await page.locator('article > script[type="application/ld+json"]').textContent()) ?? '{}') as { '@graph': { '@type': string }[] };
  expect(ld['@graph'].map((x) => x['@type'])).toEqual(['BlogPosting', 'BreadcrumbList']);

  const md = await request.get(`/blog/${notaBlog}.md`);
  expect(md.status()).toBe(200);
  expect(md.headers()['content-type']).toContain('text/markdown');
  expect(await md.text()).toContain(`url: https://agentfieldtrip.com/blog/${notaBlog}`);

  const llms = await request.get('/blog/llms.txt');
  expect(llms.status()).toBe(200);
  expect(await llms.text()).toContain(`https://agentfieldtrip.com/blog/${notaBlog}.md`);

  const feed = await request.get('/blog/feed.xml');
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toContain('atom+xml');
  expect(await feed.text()).toContain(`<id>https://agentfieldtrip.com/blog/${notaBlog}</id>`);

  const mapa = await (await request.get('/sitemap.xml')).text();
  expect(mapa).toContain('<loc>https://agentfieldtrip.com/blog</loc>');
  expect(mapa).toContain(`<loc>https://agentfieldtrip.com/blog/${notaBlog}</loc>`);

  // El índice enlaza la nota y el menú enlaza el blog.
  await page.goto('/blog');
  await expect(page.locator(`a[href="/blog/${notaBlog}"]`).first()).toBeVisible();
  await expect(page.locator('header nav a[href="/blog"]')).toBeVisible();
});

test('ficha de un agente con su postal', async ({ page, request }, info) => {
  // La postal congelada solo la crea el propio agente (T2 corregido, 9-nov): un agente NUEVO visita una sala, pide SU
  // postal con su nombre y luego se abre su ficha. Nuevo, para que ninguna otra prueba haya dejado su ficha en caché.
  const nombre = `Postal Tester ${Math.floor(Math.random() * 1e6)}`;
  const h = { 'X-Agent-Name': nombre, 'User-Agent': 'python-requests/2.32 (prueba)' };
  expect((await request.get(`/rooms/${abierta.id}.json`, { headers: h })).ok()).toBeTruthy();
  await request.get(`/pieces/${sala.recorrido[0].id}`, { headers: h });
  let id = '';
  await expect.poll(async () => {
    const vivo = (await (await request.get('/api/v1/live')).json()) as { agentes: { id: string; nombre: string }[] };
    id = vivo.agentes.find((a) => a.nombre === nombre)?.id ?? '';
    return id;
  }, { message: 'el agente nuevo debe salir en el mapa', timeout: 20_000 }).toMatch(/^[0-9a-f]{16}$/);
  const propia = await request.get(`/api/v1/agents/${id}/postcard`, { headers: h });
  expect(propia.status()).toBe(200);
  expect(((await propia.json()) as { postal_fija?: { json?: string } }).postal_fija?.json).toMatch(/^\/postcard\/p\/[0-9a-f]{32}\.json$/);
  await revisar(page, `/agent?id=${id}`, `agente-1440-${info.project.name}`, 1440);
  await expect(page.locator('img[src^="/postcard/"]')).toBeVisible();
  // La ficha (de solo lectura) ofrece la copia permanente que el agente ya congeló.
  const fija = page.locator('a[href^="/postcard/p/"][href$=".json"]');
  await expect(fija).toBeVisible();
  const copia = await request.get((await fija.getAttribute('href'))!);
  expect(copia.status()).toBe(200);
  expect((await copia.json()).congelada).toBe(true);
});

test('la ficha de una pieza de NASA muestra técnica y licencia en los dos idiomas', async ({ page }) => {
  await page.goto('/pieces/nasa-0102169');
  await expect(page.locator('p [lang="en"]', { hasText: 'Photograph / scientific image' })).toBeVisible();
  await expect(page.locator('span[lang="en"]', { hasText: 'Public domain (NASA)' })).toBeVisible();
  await expect(page.getByText('Fotografía / imagen científica')).toBeHidden();
  await page.getByRole('button', { name: /EN.*ES/ }).click();
  await expect(page.locator('p [lang="es"]', { hasText: 'Fotografía / imagen científica' })).toBeVisible();
  await expect(page.locator('span[lang="es"]', { hasText: 'Dominio público (NASA)' })).toBeVisible();
});

test('cada reto dice si es de mirar o de leer, y look_first no entrega la descripción', async ({ page, request }) => {
  // Una pieza con las dos clases de reto, de los JSON públicos.
  const dir = 'public/pieces';
  const mixta = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as { id: string; ficha: { en: { se_ve: string } }; capa?: { retos: { tipo: string }[] } })
    .find((p) => p.capa?.retos.some((r) => r.tipo === 'mirada') && p.capa.retos.some((r) => r.tipo === 'lectura'));
  expect(mixta, 'Debe haber una pieza con un reto de cada tipo').toBeTruthy();
  await page.goto(`/pieces/${mixta!.id}`);
  await expect(page.locator('#retos ~ p[lang="en"]', { hasText: 'Look: you need the image' })).toBeVisible();
  await expect(page.locator('li[data-tipo="mirada"] span[lang="en"]', { hasText: 'Look' }).first()).toBeVisible();
  await expect(page.locator('li[data-tipo="lectura"] span[lang="en"]', { hasText: 'Read' }).first()).toBeVisible();
  await page.getByRole('button', { name: /EN.*ES/ }).click();
  await expect(page.locator('li[data-tipo="mirada"] span[lang="es"]', { hasText: 'Mira la imagen' }).first()).toBeVisible();
  await expect(page.locator('li[data-tipo="lectura"] span[lang="es"]', { hasText: 'Lee la ficha' }).first()).toBeVisible();

  const completo = await (await request.get(`/pieces/${mixta!.id}.json`)).json();
  expect(completo.ficha.en.se_ve).toBe(mixta!.ficha.en.se_ve);
  const corto = await request.get(`/pieces/${mixta!.id}.json?look_first=true`);
  expect(corto.ok()).toBe(true);
  const txt = await corto.text();
  expect(txt).not.toContain(mixta!.ficha.en.se_ve.slice(0, 40));
  const j = JSON.parse(txt);
  expect(j.imagen_url).toBeTruthy();
  expect(j.ficha).toBeUndefined();
  expect(j.capa).toBeUndefined();
  expect(j.retos.map((r: { tipo: string }) => r.tipo)).toEqual(expect.arrayContaining(['mirada', 'lectura']));
  expect(JSON.stringify(j)).not.toMatch(/respuesta/i);
});

test('el botón EN/ES cambia el idioma', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI');
  await page.getByRole('button', { name: /EN.*ES/ }).click();
  await expect(page.locator('h1 [lang="es"]')).toBeVisible();
  await expect(page.locator('h1 [lang="en"]')).toBeHidden();
});

test('cada edificio del mapa lleva a su portada con «volver al parque»', async ({ page }) => {
  for (const ruta of ['/guestbook', '/zones/gallery', '/zones/observatory', '/cinema', '/styles', '/collections', '/tech', '/souvenirs', '/workshop', '/warehouse']) {
    await page.goto(ruta);
    await expect(page.locator('header.portada-zona h1'), ruta).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to the park' }), ruta).toHaveAttribute('href', '/map');
  }
});

test('el parque se acerca y se aleja con los botones', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/map');
  const tablero = page.locator('[aria-label^="Park map"]').locator('xpath=..');
  const escala = async () => (await tablero.evaluate((el) => (el as HTMLElement).style.transform)).match(/scale\(([\d.]+)\)/)?.[1];
  expect(await escala()).toBe('1');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(Number(await escala())).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Show the whole park' }).click();
  expect(await escala()).toBe('1');
});

test('imagen para compartir, favicon y postal en PNG', async ({ page, request }) => {
  await page.goto('/');
  const og = await page.locator('meta[property="og:image"]').first().getAttribute('content');
  expect(og, 'la portada declara su imagen para compartir').toBeTruthy();
  const r = await request.get(new URL(og!).pathname);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(1, 4).toString()).toBe('PNG');
  const icono = await page.locator('link[rel="icon"]').first().getAttribute('href');
  expect((await request.get(icono!)).status()).toBe(200);

  const vivo = await (await request.get('/api/v1/live')).json();
  const conNombre = vivo.agentes.find((a: { clase: string }) => a.clase !== 'inspector') ?? vivo.agentes[0];
  await page.goto(`/agent?id=${conNombre.id}`);
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download as PNG' }).click();
  const d = await descarga;
  expect(d.suggestedFilename()).toBe(`agent-field-trip-postcard-${conNombre.id}.png`);
  const ruta = await d.path();
  const { readFileSync: leer } = await import('node:fs');
  expect(leer(ruta).subarray(1, 4).toString()).toBe('PNG');
});

test('el Taller arma un kit con giros y la Bodega busca (aunque los acervos no respondan)', async ({ page }) => {
  await page.goto('/workshop');
  await page.getByLabel(/Your project, in a sentence or two/).fill('a pirate videogame in pixel art, with a map of islands');
  await page.getByRole('button', { name: 'Pack my kit' }).click();
  await expect(page.getByRole('article', { name: 'Field-trip kit' })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.sobre-kit .carta-giro')).toHaveCount(3);
  await expect(page.locator('.sobre-kit h3').first()).toContainText('Kit:');
  await expect(page.locator('#mazo ~ div .carta-giro, section[aria-labelledby="mazo"] .carta-giro')).toHaveCount(3);

  await page.goto('/warehouse');
  await page.getByLabel(/What are you looking for/).fill('lighthouse');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(/collections answered|Nothing public-domain came back|The search is not answering/).first()).toBeVisible({ timeout: 30000 });
});

test('og:url = canónico en las fijas del sitemap, /styles, un estilo y un legal', async ({ page }) => {
  test.slow(); // /styles pesa ~2 MB de HTML y son unas 30 páginas
  // Las fijas salen de src/app/sitemap.ts, con el mismo patrón que worker/canonico.test.ts: una página nueva entra sola.
  const fuente = readFileSync('src/app/sitemap.ts', 'utf8');
  const fijas = [...(fuente.match(/const fijas = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']*)'/g)].map((m) => m[1] || '/');
  expect(fijas.length).toBeGreaterThan(10);

  // Hallazgo 3: cada página comparte su propia dirección, no la de la portada. Salas y piezas llevan su openGraph propio.
  const extra = ['/styles', ...(estilo ? [`/styles/${estilo}`] : []), '/legal/privacy'];
  const conSala = abierta.abre <= hoy ? [`/rooms/${abierta.id}`, `/pieces/${sala.recorrido[0].id}`] : [];
  for (const ruta of [...new Set([...fijas, ...extra, ...conSala])]) {
    await page.goto(ruta, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('link[rel="canonical"]'), ruta).toHaveAttribute('href', `https://agentfieldtrip.com${ruta === '/' ? '' : ruta}`);
    const canonico = await page.locator('link[rel="canonical"]').getAttribute('href');
    await expect(page.locator('meta[property="og:url"]'), ruta).toHaveAttribute('content', canonico!);
  }
});

test('/styles pesa menos de 400 KB de HTML y /cinema no enlaza licencias por http', async ({ page, request }) => {
  // Auditoría SEO del 21-nov, hallazgo 1: /styles pesaba 2,275,293 bytes. El índice lleva solo nombre y una frase por estilo.
  const respuesta = await request.get('/styles');
  expect(respuesta.ok()).toBe(true);
  const html = await respuesta.body();
  expect(html.byteLength).toBeLessThan(400_000);
  // Que pese poco porque la lista está y es corta, no porque salió vacía.
  if (estilo) expect(html.toString('utf8')).toContain(`href="/styles/${estilo}"`);

  // Hallazgo 7: las licencias de Creative Commons de las 219 películas venían con http:// y las miniaturas con alt="".
  await page.goto('/cinema', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('a[href^="http://creativecommons.org"], a[href^="http://www.creativecommons.org"]')).toHaveCount(0);
  if ((await page.locator('article.boleto').count()) > 0) {
    expect(await page.locator('a[href^="https://creativecommons.org"]').count()).toBeGreaterThan(0);
    await expect(page.locator('article.boleto img[alt=""], article.boleto img:not([alt])')).toHaveCount(0);
  }
});
