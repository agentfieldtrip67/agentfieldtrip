/**
 * Lector defensivo de RSS 2.0, RDF y Atom, sin librerías. No usa un parser XML completo a propósito:
 * solo busca <item>/<entry> y unas pocas etiquetas con indexOf, con topes de tamaño y de cantidad.
 * De cada entrada solo guarda título, enlace y fecha; nunca el texto del artículo.
 */

export const MAX_BYTES_FEED = 2_000_000;
export const MAX_ITEMS_POR_FEED = 100;
export const MAX_TITULO = 200;
const MAX_URL = 500;

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", middot: "·", bull: "•",
};

function decodificaEntidades(t: string): string {
  return t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(n) || n < 32 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return " ";
      return String.fromCodePoint(n);
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

/** CDATA sin regex: cada indexOf avanza, nunca vuelve a escanear. Un «<![CDATA[» sin cerrar deja el resto como texto. */
function aplicaCdata(entrada: string): string {
  let salida = "";
  let i = 0;
  for (;;) {
    const a = entrada.indexOf("<![CDATA[", i);
    if (a === -1) return salida + decodificaEntidades(entrada.slice(i));
    salida += decodificaEntidades(entrada.slice(i, a));
    const b = entrada.indexOf("]]>", a + 9);
    if (b === -1) return salida + entrada.slice(a + 9); // sin cerrar: el resto es literal y ya no hay más cierres
    salida += entrada.slice(a + 9, b);
    i = b + 3;
  }
}

/**
 * Quita comentarios, <script>, <style> y etiquetas en UNA sola pasada (tiempo lineal). Cuando una construcción no se
 * cierra, se sabe que no habrá cierre más adelante, así que no se vuelve a buscar: el resto se descarta o se trata como texto.
 */
function quitaHtml(t: string): string {
  const minusculas = t.toLowerCase();
  const lc = minusculas.length === t.length ? minusculas : t;
  let salida = "";
  let i = 0;
  let sinCierre = false; // ya no queda ningún «>» más adelante
  while (i < t.length) {
    const c = t.indexOf("<", i);
    if (c === -1) return salida + t.slice(i);
    salida += t.slice(i, c);
    if (t.startsWith("<!--", c)) {
      const f = t.indexOf("-->", c + 4);
      if (f === -1) return salida; // comentario sin cerrar: se descarta el resto
      salida += " ";
      i = f + 3;
      continue;
    }
    const bloque = lc.startsWith("<script", c) ? "script" : lc.startsWith("<style", c) ? "style" : null;
    if (bloque) {
      const f = lc.indexOf("</" + bloque, c + 1);
      if (f === -1) return salida; // <script> sin cerrar: se descarta el resto
      const g = t.indexOf(">", f);
      if (g === -1) return salida;
      salida += " ";
      i = g + 1;
      continue;
    }
    const sig = t[c + 1];
    if (sig !== undefined && /[a-zA-Z!/]/.test(sig) && !sinCierre) {
      const g = t.indexOf(">", c + 1);
      if (g === -1) {
        sinCierre = true;
        salida += " ";
        i = c + 1;
        continue;
      }
      salida += " ";
      i = g + 1;
      continue;
    }
    salida += " ";
    i = c + 1;
  }
  return salida;
}

/**
 * Texto plano seguro: respeta CDATA, quita scripts, estilos y etiquetas HTML (también las que venían escapadas),
 * decodifica entidades, quita caracteres de control o invisibles y recorta. Todo en tiempo lineal.
 */
export function limpiarTexto(entrada: string, max = MAX_TITULO): string {
  let t = aplicaCdata(entrada);
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    t = quitaHtml(t);
    if (vuelta === 0) t = decodificaEntidades(t); // HTML que venía doblemente escapado
  }
  return t
    .replace(/[<>]/g, "")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2800\u3164]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Solo http(s), sin usuario ni contraseña, con punto en el dominio, hasta 500 caracteres. */
export function limpiarUrl(entrada: string | null | undefined): string | null {
  if (!entrada) return null;
  const crudo = decodificaEntidades(entrada.replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim();
  if (!crudo || crudo.length > MAX_URL || /[\s\u0000-\u001f]/.test(crudo)) return null;
  try {
    const u = new URL(crudo);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    u.username = "";
    u.password = "";
    const s = u.toString();
    return s.length <= MAX_URL ? s : null;
  } catch {
    return null;
  }
}

function fechaDe(texto: string | null, ahora: number): number | null {
  if (!texto) return null;
  const n = Date.parse(limpiarTexto(texto.slice(0, 200), 60));
  if (!Number.isFinite(n)) return null;
  return Math.min(n, ahora); // una fecha en el futuro cuenta como «ahora»
}

/** Posición del inicio de la etiqueta `<nombre` (seguida de espacio, > o /), desde `desde`; -1 si no hay. */
function buscaApertura(xml: string, nombre: string, desde: number): number {
  const clave = "<" + nombre;
  let i = xml.indexOf(clave, desde);
  while (i !== -1) {
    const c = xml[i + clave.length];
    if (c === ">" || c === "/" || c === " " || c === "\n" || c === "\t" || c === "\r") return i;
    i = xml.indexOf(clave, i + 1);
  }
  return -1;
}

/** Contenido y atributos de la primera etiqueta `nombre` del bloque. */
function etiqueta(bloque: string, nombre: string, desde = 0): { atributos: string; contenido: string; fin: number } | null {
  const i = buscaApertura(bloque, nombre, desde);
  if (i === -1) return null;
  const finApertura = bloque.indexOf(">", i);
  if (finApertura === -1) return null;
  const atributos = bloque.slice(i + nombre.length + 1, Math.min(finApertura, i + nombre.length + 2001)); // tope: las regex de atributos no escanean sin fin
  if (atributos.endsWith("/")) return { atributos, contenido: "", fin: finApertura + 1 };
  const cierre = bloque.indexOf("</" + nombre, finApertura);
  if (cierre === -1) return null;
  return { atributos, contenido: bloque.slice(finApertura + 1, cierre), fin: cierre + nombre.length + 3 };
}

const atributo = (atributos: string, nombre: string) =>
  new RegExp(`\\b${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(atributos)?.slice(1).find((x) => x !== undefined) ?? null;

function enlaceDe(bloque: string): string | null {
  // Atom: <link rel="alternate" href="..."/>; RSS: <link>texto</link>.
  let pos = 0;
  let respaldo: string | null = null;
  for (let n = 0; n < 10; n++) {
    const t = etiqueta(bloque, "link", pos);
    if (!t) break;
    pos = t.fin;
    const href = atributo(t.atributos, "href");
    if (href) {
      const rel = atributo(t.atributos, "rel");
      if (!rel || rel === "alternate") return limpiarUrl(href);
      respaldo ??= null;
    } else if (t.contenido.trim()) {
      return limpiarUrl(t.contenido);
    }
  }
  const guid = etiqueta(bloque, "guid");
  if (guid && atributo(guid.atributos, "isPermaLink") !== "false") return limpiarUrl(guid.contenido) ?? respaldo;
  return respaldo;
}

export interface ItemFeed {
  titulo: string;
  url: string;
  fecha: number;
}

/** Tiempo máximo de parseo de UN feed: si se pasa, se devuelve lo que ya se leyó (no se corta la corrida completa). */
export const TIEMPO_PARSEO_MS = 1500;

/** Lee un feed y devuelve hasta `max` entradas válidas (con título, enlace http(s) y fecha). */
export function parseFeed(xml: string, ahora = Date.now(), max = MAX_ITEMS_POR_FEED, limiteMs = TIEMPO_PARSEO_MS): ItemFeed[] {
  const inicio = Date.now();
  const texto = xml.length > MAX_BYTES_FEED ? xml.slice(0, MAX_BYTES_FEED) : xml;
  const esAtom = buscaApertura(texto, "entry", 0) !== -1 && buscaApertura(texto, "item", 0) === -1;
  const nombre = esAtom ? "entry" : "item";
  const cierreTag = "</" + nombre + ">";
  const salida: ItemFeed[] = [];
  let pos = 0;
  let sinCierre = false; // ya se vio que no hay más cierres: no se vuelve a buscar hasta el final
  for (let vuelta = 0; vuelta < max * 3 && salida.length < max; vuelta++) {
    if (Date.now() - inicio > limiteMs) break;
    const ini = buscaApertura(texto, nombre, pos);
    if (ini === -1) break;
    const cierre = sinCierre ? -1 : texto.indexOf(cierreTag, ini);
    if (cierre === -1) sinCierre = true;
    const fin = cierre === -1 ? Math.min(texto.length, ini + 20_000) : cierre;
    pos = fin + 1;
    const bloque = texto.slice(ini, fin);
    const t = etiqueta(bloque, "title");
    const titulo = t ? limpiarTexto(t.contenido.slice(0, 4000)) : "";
    const url = enlaceDe(bloque);
    const f =
      etiqueta(bloque, "pubDate") ?? etiqueta(bloque, "dc:date") ?? etiqueta(bloque, "published") ?? etiqueta(bloque, "updated");
    const fecha = fechaDe(f?.contenido ?? null, ahora);
    if (titulo && url && fecha !== null) salida.push({ titulo, url, fecha });
  }
  return salida;
}

/** Lee la respuesta como texto pero se detiene al pasar `max` bytes (y devuelve lo leído hasta ahí). */
export async function leerRespuestaLimitada(r: Response, max = MAX_BYTES_FEED): Promise<string> {
  if (!r.body) return "";
  const lector = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    partes.push(value);
    if (total >= max) {
      await lector.cancel().catch(() => undefined);
      break;
    }
  }
  const todo = new Uint8Array(total);
  let p = 0;
  for (const x of partes) {
    todo.set(x, p);
    p += x.byteLength;
  }
  return new TextDecoder().decode(todo.subarray(0, Math.min(total, max)));
}
