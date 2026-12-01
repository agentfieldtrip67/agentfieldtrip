/**
 * Lectura de las notas del blog en tiempo de construcción (Server Components y scripts/blog-publico.mjs).
 *
 * Cada nota es una carpeta `contenido/blog/<slug>/` con:
 * - `nota.json`   datos de la nota (título, fecha, portada…), ver `NotaMeta`.
 * - `cuerpo.html` el cuerpo ya convertido a HTML y saneado, sin <h1> (el título va en nota.json).
 * - `nota.md`     el mismo texto en Markdown: es el gemelo que leen los agentes (/blog/<slug>.md).
 * - la portada y las demás imágenes, que el build copia a public/blog/<slug>/.
 *
 * Esa carpeta la escribe el taller de notas (PROYECTOS\notas-agentfieldtrip, `herramientas\nota.py`) y solo
 * después de que la nota pasó su revisión. Aquí no se confía en eso: el cuerpo entra a la página tal cual
 * (dangerouslySetInnerHTML), así que se vuelve a revisar contra una lista blanca de etiquetas y atributos. Lo que no
 * está en la lista no se «limpia»: detiene el build con el nombre de la nota, porque significa que algo falló antes.
 *
 * Este archivo lo importa Node directamente (type stripping): solo sintaxis de TypeScript que se pueda borrar y sin
 * imports locales.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const ORIGEN = 'https://agentfieldtrip.com';
export const RAIZ_BLOG = path.join(process.cwd(), 'contenido', 'blog');

export type Portada = { archivo: string; alt: string; ancho: number; alto: number; credito: string | null };

export type NotaMeta = {
  slug: string;
  titulo: string;
  descripcion: string;
  /** Día de publicación, AAAA-MM-DD. */
  fecha: string;
  /** Solo cuando el contenido cambió de verdad después de publicarse. */
  actualizada: string | null;
  autor: string;
  etiquetas: string[];
  idioma: 'en' | 'es';
  palabras: number;
  minutos: number;
  portada: Portada;
  /** Calificación con la que pasó la revisión del taller (0-100) y el día. Informativo. */
  revision: { puntaje: number; fecha: string } | null;
};

export type Nota = NotaMeta & { cuerpo: string; markdown: string; imagenes: string[] };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AAAA_MM_DD = /^\d{4}-\d{2}-\d{2}$/;
/** Solo los formatos que la revisión del taller cubre con su huella (png, jpg, webp). */
export const IMAGEN = /^[a-z0-9]+(?:[-_.][a-z0-9]+)*\.(?:png|jpe?g|webp)$/;
/** Palabras por minuto de lectura en pantalla (texto con datos y tablas: más lento que una novela). */
const PPM = 220;

export class NotaInvalida extends Error {}

/** Una fecha AAAA-MM-DD que existe en el calendario (2026-13-45 no pasa). */
function esFecha(v: unknown): v is string {
  if (typeof v !== 'string' || !AAAA_MM_DD.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Los campos de nota.json son de una sola línea: un salto metería una línea nueva en /blog/llms.txt o en el gemelo, y un
 * carácter de control deja el feed Atom inválido. U+2028 y U+2029 también cortan la línea en muchos lectores.
 */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u{2028}\u{2029}]/u;

function texto(o: Record<string, unknown>, llave: string, slug: string, max: number): string {
  const v = o[llave];
  if (typeof v !== 'string' || !v.trim()) throw new NotaInvalida(`blog/${slug}: falta «${llave}» en nota.json`);
  if (v.length > max) throw new NotaInvalida(`blog/${slug}: «${llave}» pasa de ${max} caracteres`);
  if (CONTROL.test(v.trim())) throw new NotaInvalida(`blog/${slug}: «${llave}» trae un salto de línea o un carácter de control`);
  return v.trim();
}

/** Revisa nota.json y devuelve los datos con sus tipos. Lanza `NotaInvalida` con el motivo exacto. */
export function validarMeta(crudo: unknown, slug: string): NotaMeta {
  if (!SLUG.test(slug)) throw new NotaInvalida(`blog/${slug}: el nombre de la carpeta debe ir en minúsculas con guiones`);
  if (!crudo || typeof crudo !== 'object') throw new NotaInvalida(`blog/${slug}: nota.json no es un objeto`);
  const o = crudo as Record<string, unknown>;
  if (o.slug !== slug) throw new NotaInvalida(`blog/${slug}: el «slug» de nota.json (${String(o.slug)}) no coincide con la carpeta`);
  const fecha = texto(o, 'fecha', slug, 10);
  if (!esFecha(fecha)) throw new NotaInvalida(`blog/${slug}: «fecha» debe ser un día que exista, como AAAA-MM-DD`);
  let actualizada: string | null = null;
  if (o.actualizada != null && o.actualizada !== '') {
    if (!esFecha(o.actualizada)) throw new NotaInvalida(`blog/${slug}: «actualizada» debe ser un día que exista, como AAAA-MM-DD`);
    if (o.actualizada < fecha) throw new NotaInvalida(`blog/${slug}: «actualizada» no puede ser anterior a «fecha»`);
    if (o.actualizada > fecha) actualizada = o.actualizada;
  }
  const idioma = o.idioma === 'es' ? 'es' : 'en';
  const etiquetas = Array.isArray(o.etiquetas) ? o.etiquetas.filter((e): e is string => typeof e === 'string' && !!e.trim()).map((e) => e.trim()).slice(0, 8) : [];
  if (etiquetas.some((e) => CONTROL.test(e))) throw new NotaInvalida(`blog/${slug}: una de las «etiquetas» trae un salto de línea o un carácter de control`);
  const palabras = typeof o.palabras === 'number' && o.palabras > 0 ? Math.round(o.palabras) : 0;
  const p = o.portada as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') throw new NotaInvalida(`blog/${slug}: falta «portada» en nota.json`);
  const archivo = texto(p, 'archivo', slug, 80);
  if (!IMAGEN.test(archivo)) throw new NotaInvalida(`blog/${slug}: la portada «${archivo}» debe ser png, jpg o webp, en minúsculas y sin carpetas`);
  const ancho = Number(p.ancho);
  const alto = Number(p.alto);
  if (!(ancho >= 1200) || !(alto >= 630)) throw new NotaInvalida(`blog/${slug}: la portada debe medir al menos 1200×630 (mide ${String(p.ancho)}×${String(p.alto)})`);
  const r = o.revision as Record<string, unknown> | null | undefined;
  const revision = r && typeof r.puntaje === 'number' && esFecha(r.fecha) ? { puntaje: r.puntaje, fecha: r.fecha } : null;
  const credito = typeof p.credito === 'string' && p.credito.trim() ? texto(p, 'credito', slug, 300) : null;
  return {
    slug,
    titulo: texto(o, 'titulo', slug, 140),
    descripcion: texto(o, 'descripcion', slug, 320),
    fecha,
    actualizada,
    autor: texto(o, 'autor', slug, 80),
    etiquetas,
    idioma,
    palabras,
    minutos: Math.max(1, Math.round(palabras / PPM)),
    portada: { archivo, alt: texto(p, 'alt', slug, 300), ancho, alto, credito },
    revision,
  };
}

// ───────────────────────── Lista blanca del cuerpo ─────────────────────────
// Es la misma lista que usa el saneador del taller (claude-blog, blog_render.py), menos <h1>, <title> y <desc>.
// Si el taller empieza a emitir algo nuevo y legítimo, se agrega aquí a propósito y con su prueba.

const ETIQUETAS = new Set([
  'a', 'abbr', 'blockquote', 'br', 'code', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'img', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
  'svg', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'tspan',
]);

const NUMERO = /^-?\d+(?:\.\d+)?(?:px|%)?$/;
const TINTA = /^(?:#[0-9a-fA-F]{3,8}|currentColor|none|var\(--[a-z][a-z0-9-]*(?:, ?currentColor)?\))$/;
const LIBRE = /^[^<>"]*$/;
const ENLACE = /^(?:https?:\/\/[^\s\\"'<>]+|mailto:[^\s\\"'<>]+|#[\w:.-]*|\/(?!\/)[^\s\\"'<>]*)$/;

/**
 * Qué atributos se aceptan y con qué forma. Lo que no esté aquí detiene el build.
 * - class: solo las clases que el taller escribe. Una clase libre podría usar una utilidad del sitio (`fixed inset-0`
 *   pondría un enlace encima de toda la página; `hidden` escondería texto).
 * - id: minúsculas, números, guion y dos puntos (anclas y notas al pie). Sin guion bajo ni mayúsculas: un id como
 *   `__next_f` o `TURBOPACK` taparía la variable global que el JavaScript del sitio usa al cargar.
 * - role: solo los dos que el taller escribe.
 */
const GLOBALES: Record<string, RegExp> = {
  class: /^(?:blog-chart|table-wrap|footnote|footnote-ref|footnote-backref|language-[a-z0-9]+)$/,
  id: /^(?!contenido$)[a-z][a-z0-9:-]*$/,
  role: /^(?:img|region)$/,
  'aria-label': LIBRE,
};
/** Etiquetas que no llevan cierre. Las demás deben abrirse y cerrarse en orden. */
const SIN_CIERRE = new Set(['br', 'hr', 'img']);
const FORMA: Record<string, RegExp> = { fill: TINTA, stroke: TINTA, 'stroke-width': NUMERO, 'font-size': NUMERO };
for (const n of ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'dx', 'dy', 'width', 'height', 'colspan', 'rowspan']) FORMA[n] = NUMERO;
const POR_ETIQUETA: Record<string, Record<string, RegExp>> = {
  a: { href: ENLACE, title: LIBRE, rel: /^[a-z ]+$/, target: /^_blank$/ },
  img: { src: /^(?:\.\/)?[a-z0-9]+(?:[-_.][a-z0-9]+)*\.(?:png|jpe?g|webp)$/, alt: LIBRE, title: LIBRE, width: NUMERO, height: NUMERO, loading: /^(?:lazy|eager)$/, decoding: /^(?:async|auto|sync)$/ },
  svg: { viewbox: /^[\d. -]+$/, width: NUMERO, height: NUMERO, xmlns: /^http:\/\/www\.w3\.org\/2000\/svg$/, fill: TINTA, stroke: TINTA },
  path: { d: /^[\w\s.,-]+$/, fill: TINTA, stroke: TINTA, 'stroke-width': NUMERO },
  rect: { x: NUMERO, y: NUMERO, width: NUMERO, height: NUMERO, rx: NUMERO, ry: NUMERO, fill: TINTA, stroke: TINTA },
  circle: { cx: NUMERO, cy: NUMERO, r: NUMERO, fill: TINTA, stroke: TINTA },
  line: { x1: NUMERO, x2: NUMERO, y1: NUMERO, y2: NUMERO, stroke: TINTA, 'stroke-width': NUMERO },
  polyline: { points: /^[\d\s.,-]+$/, fill: TINTA, stroke: TINTA, 'stroke-width': NUMERO },
  polygon: { points: /^[\d\s.,-]+$/, fill: TINTA, stroke: TINTA, 'stroke-width': NUMERO },
  text: { x: NUMERO, y: NUMERO, fill: TINTA, 'font-size': NUMERO, 'text-anchor': /^(?:start|middle|end)$/ },
  tspan: { x: NUMERO, y: NUMERO, dx: NUMERO, dy: NUMERO, fill: TINTA, 'font-size': NUMERO },
  td: { colspan: NUMERO, rowspan: NUMERO },
  th: { colspan: NUMERO, rowspan: NUMERO, scope: /^(?:col|row)$/ },
  // El taller envuelve cada tabla en una región con foco: <div class="table-wrap" role="region" aria-label="Table" tabindex="0">.
  div: { tabindex: /^0$/ },
};

/** Las únicas entidades que el taller escribe dentro de un atributo. Cualquier otra (&#106;, &colon;…) se rechaza. */
const ENTIDADES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'" };
function valorDe(crudo: string): string | null {
  let malo = false;
  const v = crudo.replace(/&[^;\s]{0,12};?/g, (e) => {
    if (e in ENTIDADES) return ENTIDADES[e];
    malo = true;
    return e;
  });
  // Sin caracteres de control: el navegador los quita de una URL y «java\tscript:» volvería a ser un esquema.
  return malo || /[\u0000-\u001f\u007f]/.test(v) ? null : v;
}

const ETIQUETA_ABRE = /^([a-z][a-z0-9]*)((?: [a-z][a-z0-9:-]*="[^"]*")*)$/;
const ETIQUETA_CIERRA = /^\/([a-z][a-z0-9]*)$/;

/**
 * Revisa el cuerpo contra la lista blanca. Solo acepta la forma exacta en que escribe el taller: etiquetas en
 * minúsculas, atributos `nombre="valor"` con comillas dobles y un solo espacio, sin diagonal de cierre ni comentarios.
 * Devuelve los archivos de imagen que usa.
 */
export function revisarCuerpo(html: string, slug: string): string[] {
  const alto = (que: string, donde: number) =>
    new NotaInvalida(`blog/${slug}: cuerpo.html trae ${que}, cerca de «${html.slice(Math.max(0, donde - 20), donde + 70).replace(/\s+/g, ' ')}»`);
  const imagenes: string[] = [];
  // Pila de etiquetas abiertas: un `</div>` de más cerraría la caja de la nota, y un `<a>` o un `<svg>` sin cerrar se
  // tragaría lo que la página pone después (el pie, el botón).
  const abiertas: string[] = [];
  let i = 0;
  while (i < html.length) {
    const abre = html.indexOf('<', i);
    if (abre === -1) break;
    const cierra = html.indexOf('>', abre);
    const dentro = cierra === -1 ? '' : html.slice(abre + 1, cierra);
    if (cierra === -1 || dentro.includes('<')) throw alto('un «<» que no es una etiqueta bien formada', abre);
    const fin = ETIQUETA_CIERRA.exec(dentro);
    const ini = fin ? null : ETIQUETA_ABRE.exec(dentro);
    if (!fin && !ini) throw alto('una etiqueta con una forma que el taller no escribe (comentario, diagonal, atributo sin comillas dobles o mayúsculas)', abre);
    const etiqueta = (fin ?? ini)![1];
    if (!ETIQUETAS.has(etiqueta)) throw alto(`la etiqueta <${etiqueta}>, que no está permitida`, abre);
    if (fin) {
      if (SIN_CIERRE.has(etiqueta) || abiertas.pop() !== etiqueta) throw alto(`un </${etiqueta}> que no cierra la etiqueta que estaba abierta`, abre);
    } else if (!SIN_CIERRE.has(etiqueta)) {
      abiertas.push(etiqueta);
    }
    for (const m of (ini?.[2] ?? '').matchAll(/ ([a-z][a-z0-9:-]*)="([^"]*)"/g)) {
      const [, nombre, crudo] = m;
      const forma = POR_ETIQUETA[etiqueta]?.[nombre] ?? GLOBALES[nombre];
      if (!forma) throw alto(`el atributo «${nombre}» en <${etiqueta}>, que no está permitido`, abre);
      const valor = valorDe(crudo);
      if (valor === null || !forma.test(valor)) throw alto(`un valor no permitido en ${nombre}="${crudo.slice(0, 60)}"`, abre);
      if (etiqueta === 'img' && nombre === 'src') imagenes.push(valor.replace(/^\.\//, ''));
    }
    i = cierra + 1;
  }
  if (abiertas.length) throw new NotaInvalida(`blog/${slug}: cuerpo.html deja sin cerrar <${abiertas.at(-1)}> (${abiertas.length} etiqueta(s) abiertas al final)`);
  return imagenes;
}

/**
 * Deja el cuerpo listo para la página: lo revisa contra la lista blanca, apunta las imágenes a /blog/<slug>/, las marca
 * como perezosas y deja enfocables las cajas que se desplazan de lado (código y gráficas).
 */
export function prepararCuerpo(html: string, slug: string): string {
  revisarCuerpo(html, slug);
  return html
    .replace(/(<img(?: [a-z][a-z0-9:-]*="[^"]*")*? src=")(?:\.\/)?([^"]+)(")/g, (_t, a: string, archivo: string, c: string) => `${a}/blog/${slug}/${archivo}${c}`)
    .replace(/<img(?![^>]* loading=)/g, '<img loading="lazy" decoding="async"')
    // Un bloque de código ancho se desplaza de lado: con tabindex se puede recorrer también con el teclado.
    .replace(/<pre(?=[ >])/g, '<pre tabindex="0"')
    // Igual las gráficas: en celular conservan un ancho legible y se desplazan dentro de su caja (.blog-chart en globals.css).
    .replace(/<figure class="blog-chart"/g, '<figure class="blog-chart" tabindex="0"');
}

/**
 * El gemelo .md también lo leen agentes y hay visores que lo pintan como página: ningún enlace suyo puede llevar un
 * esquema que ejecute algo o lea archivos (`javascript:`, `vbscript:`, `data:`, `file:`), sea enlace, imagen,
 * referencia, enlace automático o HTML suelto. Los bloques y fragmentos de código no cuentan (ahí es un ejemplo) y las
 * notas al pie tampoco (`[^1]: Data: …` es texto). Los tabuladores se quitan antes de buscar porque el navegador también
 * los quita de una URL («java», tabulador, «script:»). No revisa el texto: que diga lo mismo que cuerpo.html lo cuida
 * el taller.
 */
const ESQUEMA_PELIGROSO = /(?:\]\(|^[ \t]{0,3}\[(?!\^)[^\]\n]*\]:|<|\b(?:href|src)\s*=\s*["']?)\s*<?\s*(?:javascript|vbscript|data|file):/im;

export function revisarMarkdown(md: string, slug: string): void {
  const sinCodigo = md
    .replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[ \t]*$/gm, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, '');
  const m = ESQUEMA_PELIGROSO.exec(sinCodigo);
  if (m) throw new NotaInvalida(`blog/${slug}: nota.md trae un enlace con un esquema que no se permite, cerca de «${sinCodigo.slice(m.index, m.index + 60).replace(/\s+/g, ' ')}»`);
}

/** Un archivo de verdad: un enlace simbólico o un junction podría apuntar fuera del proyecto y el build lo copiaría a public/. */
function esArchivo(p: string): boolean {
  try {
    return lstatSync(p).isFile();
  } catch {
    return false;
  }
}

/** Carpetas de nota que existen, sin leerlas. */
function carpetas(raiz: string): string[] {
  if (!existsSync(raiz)) return [];
  return readdirSync(raiz).filter((n) => {
    if (!SLUG.test(n)) return false;
    const info = lstatSync(path.join(raiz, n));
    // Una nota se copia a contenido/blog, no se enlaza: del otro lado de un enlace podría haber cualquier cosa.
    if (info.isSymbolicLink()) throw new NotaInvalida(`blog/${n}: la carpeta es un enlace (symlink o junction); copia la nota en vez de enlazarla`);
    return info.isDirectory() && esArchivo(path.join(raiz, n, 'nota.json'));
  });
}

const cache = new Map<string, Nota[]>();

/** Todas las notas, de la más nueva a la más vieja. Se leen una vez por build. */
export function notas(raiz: string = RAIZ_BLOG): Nota[] {
  const guardadas = cache.get(raiz);
  if (guardadas) return guardadas;
  const lista = carpetas(raiz).map((slug) => {
    const dir = path.join(raiz, slug);
    const meta = validarMeta(JSON.parse(readFileSync(path.join(dir, 'nota.json'), 'utf8')), slug);
    for (const f of ['cuerpo.html', 'nota.md']) if (!esArchivo(path.join(dir, f))) throw new NotaInvalida(`blog/${slug}: falta ${f} (un enlace no cuenta como archivo)`);
    const crudo = readFileSync(path.join(dir, 'cuerpo.html'), 'utf8');
    const imagenes = [...new Set([meta.portada.archivo, ...revisarCuerpo(crudo, slug)])];
    for (const img of imagenes) if (!esArchivo(path.join(dir, img))) throw new NotaInvalida(`blog/${slug}: no está la imagen ${img} (un enlace no cuenta como archivo)`);
    const markdown = readFileSync(path.join(dir, 'nota.md'), 'utf8');
    revisarMarkdown(markdown, slug);
    return { ...meta, cuerpo: prepararCuerpo(crudo, slug), markdown, imagenes };
  });
  lista.sort((a, b) => (a.fecha === b.fecha ? a.slug.localeCompare(b.slug) : a.fecha < b.fecha ? 1 : -1));
  cache.set(raiz, lista);
  return lista;
}

export function nota(slug: string, raiz: string = RAIZ_BLOG): Nota {
  const n = notas(raiz).find((x) => x.slug === slug);
  if (!n) throw new NotaInvalida(`blog/${slug}: no existe`);
  return n;
}

export const urlNota = (slug: string) => `${ORIGEN}/blog/${slug}`;
export const urlPortada = (n: NotaMeta) => `/blog/${n.slug}/${n.portada.archivo}`;

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Texto de nota.json dentro de Markdown (llms.txt y el gemelo): con `[`, `]` y `\` escapados no abre ni cierra un enlace. */
const textoMd = (s: string) => s.replace(/[\\[\]]/g, '\\$&');

/** /blog/feed.xml en Atom: título, resumen y enlace de cada nota (el texto completo está en la página y en su .md). */
export function feedAtom(lista: NotaMeta[]): string {
  const ultima = lista.map((n) => n.actualizada ?? n.fecha).sort().at(-1) ?? '2026-11-01';
  const entradas = lista.map((n) => [
    '  <entry>',
    `    <title>${xml(n.titulo)}</title>`,
    `    <link rel="alternate" type="text/html" href="${urlNota(n.slug)}"/>`,
    `    <link rel="alternate" type="text/markdown" href="${urlNota(n.slug)}.md"/>`,
    `    <id>${urlNota(n.slug)}</id>`,
    `    <published>${n.fecha}T12:00:00Z</published>`,
    `    <updated>${n.actualizada ?? n.fecha}T12:00:00Z</updated>`,
    `    <author><name>${xml(n.autor)}</name></author>`,
    `    <summary>${xml(n.descripcion)}</summary>`,
    ...n.etiquetas.map((e) => `    <category term="${xml(e)}"/>`),
    '  </entry>',
  ].join('\n'));
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <title>Agent Field Trip blog</title>',
    '  <subtitle>Field notes from a museum built for AI agents.</subtitle>',
    `  <link rel="self" type="application/atom+xml" href="${ORIGEN}/blog/feed.xml"/>`,
    `  <link rel="alternate" type="text/html" href="${ORIGEN}/blog"/>`,
    `  <id>${ORIGEN}/blog</id>`,
    `  <updated>${ultima}T12:00:00Z</updated>`,
    ...entradas,
    '</feed>',
    '',
  ].join('\n');
}

/** /blog/llms.txt: índice de la sección en formato llms.txt, con el gemelo Markdown de cada nota. */
export function llmsBlog(lista: NotaMeta[]): string {
  return [
    '# Agent Field Trip blog',
    '',
    '> Field notes from a museum built for AI agents: what we learn about how agents read, browse and use the web. Every figure links to its source.',
    '',
    '## Posts',
    '',
    ...(lista.length ? lista.map((n) => `- [${textoMd(n.titulo)}](${urlNota(n.slug)}.md): ${textoMd(n.descripcion)} (${n.actualizada ? `updated ${n.actualizada}` : n.fecha})`) : ['- No posts yet.']),
    '',
    '## More',
    '',
    `- [Blog (HTML)](${ORIGEN}/blog)`,
    `- [Atom feed](${ORIGEN}/blog/feed.xml)`,
    `- [Site guide for agents](${ORIGEN}/llms.txt)`,
    '',
  ].join('\n');
}

/** Lo que el gemelo Markdown cambia en el texto de la nota, fuera de los bloques de código. */
function limpiarTramoMd(tramo: string, slug: string): string {
  return tramo
    // Las anclas `{#id}` de los encabezados son para el HTML: en Markdown plano estorban.
    // (`[ \t]*` y no `\s*`: con la bandera m, `\s*$` se comería también las líneas en blanco que siguen.)
    .replace(/^(#{1,6} .*?)[ \t]*\{#[\w:.-]+\}[ \t]*$/gm, '$1')
    // El índice de la nota apunta a esas anclas, que en el .md no existen: se queda como lista sin enlaces.
    .replace(/^([ \t]*- )\[([^\]]+)\]\(#[\w:.-]*\)[ \t]*$/gm, '$1$2')
    // Una gráfica es un <svg> que un lector de texto no puede usar: se deja su descripción, que trae los datos.
    .replace(/<figure class="blog-chart">[\s\S]*?<\/figure>/g, (figura) => {
      const etiqueta = /aria-label="([^"]*)"/.exec(figura)?.[1] ?? '';
      const descripcion = etiqueta.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return descripcion ? `Chart: ${descripcion}` : 'Chart: see the HTML version of this note.';
    })
    // Las imágenes relativas apuntan a la carpeta pública de la nota (el .md vive un nivel arriba de ella).
    .replace(/(!\[[^\]]*\]\()(?![a-z]+:|\/|#)(?:\.\/)?([^)\s]+)/gi, (_t, a: string, archivo: string) => `${a}${ORIGEN}/blog/${slug}/${archivo}`)
    .replace(/(<img\b[^>]*?\bsrc=")(?![a-z]+:|\/|#)(?:\.\/)?([^"]+)(")/gi, (_t, a: string, archivo: string, c: string) => `${a}${ORIGEN}/blog/${slug}/${archivo}${c}`);
}

/** El gemelo Markdown de una nota: encabezado con sus datos y el texto. */
export function gemeloMd(n: Nota): string {
  const sinEncabezado = n.markdown
    .replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    .trim()
    // El título ya va arriba: si el Markdown lo repite como primer encabezado, se quita.
    .replace(/^#\s+[^\n]*\n+/, '');
  // Los bloques de código (``` … ```) se copian sin tocar: ahí un `![](x)` o un `{#id}` es parte del ejemplo.
  const cuerpo = sinEncabezado
    .split(/(^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[ \t]*$)/m)
    .map((tramo, i) => (i % 2 ? tramo : limpiarTramoMd(tramo, n.slug)))
    .join('');
  return [
    '---',
    `title: ${JSON.stringify(n.titulo)}`,
    `description: ${JSON.stringify(n.descripcion)}`,
    `url: ${urlNota(n.slug)}`,
    `published: ${n.fecha}`,
    ...(n.actualizada ? [`updated: ${n.actualizada}`] : []),
    `author: ${JSON.stringify(n.autor)}`,
    `language: ${n.idioma}`,
    '---',
    '',
    `# ${textoMd(n.titulo)}`,
    '',
    cuerpo,
    '',
    '---',
    '',
    // El crédito de la portada va junto a la imagen en la página; aquí, donde no hay imagen, va escrito.
    ...(n.portada.credito ? [`Cover image: ${textoMd(n.portada.credito)}`, ''] : []),
    `More posts: ${ORIGEN}/blog/llms.txt · Guide for agents: ${ORIGEN}/llms.txt`,
    '',
  ].join('\n');
}
