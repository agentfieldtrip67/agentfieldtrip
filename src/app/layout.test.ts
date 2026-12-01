import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { resolveAlternates } from 'next/dist/lib/metadata/resolvers/resolve-basics';
import { resolveOpenGraph } from 'next/dist/lib/metadata/resolvers/resolve-opengraph';

// Del layout solo importa su `metadata`: las fuentes de Google y los componentes no entran en esta prueba.
vi.mock('next/font/google', () => ({ Bricolage_Grotesque: () => ({ variable: '' }), Newsreader: () => ({ variable: '' }) }));
vi.mock('@/components/Encabezado', () => ({ Encabezado: () => null }));
vi.mock('@/components/Pie', () => ({ Pie: () => null }));
vi.mock('@/components/HerramientasWebMcp', () => ({ HerramientasWebMcp: () => null }));
vi.mock('@/lib/datos', async () => await import('../lib/datos'));

import { metadata } from './layout';

const SITIO = 'https://agentfieldtrip.com';
const APP = 'src/app';
const contexto = { trailingSlash: false, isStaticMetadataRouteFile: false };

/**
 * Lo que Next 16 escribe en og:url y en el canónico de una página que hereda el openGraph del layout, con sus propias
 * funciones (las mismas que usa el build): el openGraph del layout se resuelve con la ruta de cada página.
 */
async function enPagina(ruta: string) {
  const base = metadata.metadataBase as URL;
  const og = await resolveOpenGraph(metadata.openGraph, base, Promise.resolve(ruta), contexto, null);
  const alt = await resolveAlternates({ canonical: ruta }, base, Promise.resolve(ruta), contexto);
  return { ogUrl: String(og?.url), canonico: String(alt?.canonical?.url) };
}

function paginas(dir = APP): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? paginas(path.join(dir, e.name)) : e.name === 'page.tsx' ? [path.join(dir, e.name)] : [],
  );
}
const rutaDe = (archivo: string) => `/${path.relative(APP, path.dirname(archivo)).split(path.sep).join('/')}`;
/** `/rooms/${id}` y `/rooms/[id]` → `/rooms/:p`, para comparar el canónico declarado con la carpeta de la página. */
const patron = (r: string) => r.replace(/\$\{[^}]+\}/g, ':p').replace(/\[[^\]]+\]/g, ':p');

describe('og:url = canónico (auditoría SEO del 21-nov, hallazgo 3)', () => {
  it('una página que hereda el openGraph del layout comparte su propia dirección, no la de la portada', async () => {
    for (const ruta of ['/loaner', '/styles', '/styles/copperplate-engraved-cartography', '/legal/privacy', '/zones/gallery', '/developers/nvidia']) {
      const { ogUrl, canonico } = await enPagina(ruta);
      expect(ogUrl, ruta).toBe(`${SITIO}${ruta}`);
      expect(canonico, ruta).toBe(ogUrl);
    }
  });

  it('la portada queda igual que antes: https://agentfieldtrip.com, sin diagonal final', async () => {
    expect(await enPagina('/')).toEqual({ ogUrl: SITIO, canonico: SITIO });
  });

  it('el openGraph del layout conserva el tipo y el nombre del sitio', () => {
    expect(metadata.openGraph).toMatchObject({ type: 'website', siteName: 'Agent Field Trip' });
  });

  it('toda página que se indexa declara como canónico su propia ruta (de esa misma ruta sale su og:url)', () => {
    let conCanonico = 0;
    for (const archivo of paginas()) {
      const fuente = readFileSync(archivo, 'utf8');
      const ruta = rutaDe(archivo);
      const m = /canonical:\s*(['`])([^'`]*)\1/.exec(fuente);
      if (!m) {
        // Sin canónico propio heredaría el de la portada: solo se vale en las que no se indexan.
        expect(fuente, `${ruta} no declara canónico: debe llevar noindex`).toMatch(/robots:\s*\{\s*index:\s*false/);
        continue;
      }
      expect(patron(m[2]), ruta).toBe(patron(ruta));
      conCanonico++;
    }
    expect(conCanonico).toBeGreaterThan(30);
  });

  it('una página con openGraph propio repite su url: ese openGraph reemplaza entero el del layout', () => {
    for (const archivo of paginas()) {
      for (const m of readFileSync(archivo, 'utf8').matchAll(/openGraph:\s*\{([^}]*)/g)) expect(m[1], rutaDe(archivo)).toMatch(/\burl:/);
    }
  });
});

/** Texto de un literal de cadena tal como sale en la página. */
const literal = (s: string) => s.replace(/\\(.)/g, '$1');

describe('títulos de 30 a 60 caracteres (con la plantilla del layout) y descripciones de 70 a 160 (hallazgo 8)', () => {
  const plantilla = (metadata.title as { template: string }).template;
  const sufijo = plantilla.replace('%s', '');

  it('la plantilla sigue siendo «%s · Agent Field Trip»', () => {
    expect(plantilla).toBe('%s · Agent Field Trip');
  });

  // Toda página que se indexa y escribe su `export const metadata` (las de `generateMetadata` lo arman con datos y se
  // prueban aparte). Antes era una lista fija de 13 rutas y /blog, que llegó después, se quedó fuera con 64 y 166
  // caracteres (revisión limpia del 22-nov). La que no escribe título o descripción hereda los del layout.
  const indexables = paginas().filter((a) => {
    const fuente = readFileSync(a, 'utf8');
    return fuente.includes('export const metadata') && !/robots:\s*\{\s*index:\s*false/.test(fuente);
  });

  it('la revisión recorre todas las páginas que se indexan, también /blog', () => {
    const rutas = indexables.map(rutaDe);
    expect(rutas).toContain('/blog');
    expect(rutas).toContain('/');
    expect(rutas.length).toBeGreaterThanOrEqual(25); // 28 el 22-nov-2026
  });

  for (const archivo of indexables) {
    it(rutaDe(archivo), () => {
      const fuente = readFileSync(archivo, 'utf8');
      const ini = fuente.indexOf('export const metadata');
      const bloque = fuente.slice(ini, fuente.indexOf('\n};', ini));
      const t = /\btitle:\s*(\{\s*absolute:\s*)?(['"])((?:\\.|(?!\2).)*)\2/.exec(bloque);
      const d = /\bdescription:\s*(['"])((?:\\.|(?!\1).)*)\1/.exec(bloque);
      expect(t || !/\btitle:/.test(bloque), 'título como texto').toBeTruthy();
      expect(d || !/\bdescription:/.test(bloque), 'descripción como texto').toBeTruthy();
      const titulo = !t ? (metadata.title as { default: string }).default : t[1] ? literal(t[3]) : literal(t[3]) + sufijo;
      expect(titulo.length, titulo).toBeGreaterThanOrEqual(30);
      expect(titulo.length, titulo).toBeLessThanOrEqual(60);
      const descripcion = d ? literal(d[2]) : String(metadata.description);
      expect(descripcion.length, descripcion).toBeGreaterThanOrEqual(70);
      expect(descripcion.length, descripcion).toBeLessThanOrEqual(160);
    });
  }

  it('/zones/gallery y /zones/observatory: la descripción sale de `descripcion`, no del texto largo de la portada', () => {
    const fuente = readFileSync(`${APP}/zones/[id]/page.tsx`, 'utf8');
    expect(fuente).toMatch(/description:\s*e\.descripcion\b/);
    const titulos = [...fuente.matchAll(/\btitulo:\s*'([^']*)'/g)].map((m) => literal(m[1]) + sufijo);
    const descripciones = [...fuente.matchAll(/\bdescripcion:\s*(['"])((?:\\.|(?!\1).)*)\1/g)].map((m) => literal(m[2]));
    expect(titulos).toHaveLength(2);
    expect(descripciones).toHaveLength(2);
    for (const t of titulos) expect(t.length, t).toBeGreaterThanOrEqual(30);
    for (const d of descripciones) {
      expect(d.length, d).toBeGreaterThanOrEqual(70);
      expect(d.length, d).toBeLessThanOrEqual(160);
    }
  });
});
