/**
 * HTML exportado por Next → Markdown. Lo usa scripts/paginas-md.mjs para sacar el gemelo `.md` de cada página fija
 * (/about.md, /developers.md…). Solo lee el `<main>`; no depende de nada del navegador.
 *
 * Este archivo lo importa Node directamente (type stripping): solo sintaxis de TypeScript que se pueda borrar
 * (nada de enums ni de propiedades en el constructor) y con la extensión `.ts` en el import del script.
 *
 * Reglas del museo:
 * - Las páginas son bilingües (`<span lang="en">` junto a `<span lang="es">`): el gemelo queda en inglés, porque el
 *   español de al lado dice lo mismo y duplicaría cada línea. Un elemento `lang="es"` sin hermano `lang="en"` se conserva.
 * - Lo que no es contenido se descarta: scripts, estilos, svg, botones, formularios, lo oculto y los índices de
 *   anclas «On this page» (sus enlaces `#algo` no existen en el .md).
 * - Los enlaces relativos salen absolutos, con el origen del sitio.
 */

export const ORIGEN = 'https://agentfieldtrip.com';
export const SUFIJO_SITIO = ' · Agent Field Trip';

type Texto = { t: 'x'; texto: string };
type Elemento = { t: 'e'; tag: string; attrs: Record<string, string>; hijos: Nodo[] };
type Nodo = Texto | Elemento;
type Ctx = { origen: string; ruta: string };

const VACIOS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track']);
const CRUDOS = new Set(['script', 'style', 'textarea', 'title']);
const DESCARTAR = new Set(['script', 'style', 'svg', 'button', 'form', 'input', 'select', 'textarea', 'noscript', 'template', 'iframe', 'canvas', 'head', 'dialog']);
const BLOQUES = new Set([
  'p', 'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'nav', 'ul', 'ol', 'li', 'table', 'pre', 'blockquote', 'figure',
  'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'details', 'summary', 'dl', 'dt', 'dd', 'caption', 'thead', 'tbody', 'tfoot', 'tr',
]);

const NOMBRADAS: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', bull: '•', times: '×', rarr: '→', larr: '←',
  uarr: '↑', darr: '↓', eacute: 'é', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Eacute: 'É', Aacute: 'Á',
  Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', iexcl: '¡', iquest: '¿', deg: '°', euro: '€', shy: '',
};

/** Decodifica entidades HTML con nombre (las comunes) y numéricas. Lo desconocido se deja tal cual. */
export function decodificarEntidades(t: string): string {
  return t.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,8});/g, (todo, cuerpo: string) => {
    if (cuerpo[0] === '#') {
      const n = cuerpo[1] === 'x' || cuerpo[1] === 'X' ? parseInt(cuerpo.slice(2), 16) : parseInt(cuerpo.slice(1), 10);
      if (!Number.isFinite(n) || n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return todo;
      return String.fromCodePoint(n);
    }
    return Object.prototype.hasOwnProperty.call(NOMBRADAS, cuerpo) ? NOMBRADAS[cuerpo] : todo;
  });
}

function leerAtributos(crudo: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(crudo))) attrs[m[1].toLowerCase()] = decodificarEntidades(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

/** Parser tolerante: construye un árbol con lo que Next exporta (HTML bien formado, con comentarios `<!-- -->`). */
export function parsear(html: string): Elemento {
  const raiz: Elemento = { t: 'e', tag: '#raiz', attrs: {}, hijos: [] };
  const pila: Elemento[] = [raiz];
  const re = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!')) continue; // comentario o doctype
    if (m[1]) {
      const tag = m[1].toLowerCase();
      for (let i = pila.length - 1; i > 0; i--) {
        if (pila[i].tag === tag) {
          pila.length = i;
          break;
        }
      }
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const crudoAttrs = m[3] ?? '';
      const autoCerrado = crudoAttrs.trimEnd().endsWith('/');
      // Un <li> nuevo cierra al <li> abierto que tenga justo encima (listas sin cierre explícito).
      if (tag === 'li' && pila[pila.length - 1].tag === 'li') pila.pop();
      const padre = pila[pila.length - 1];
      const el: Elemento = { t: 'e', tag, attrs: leerAtributos(crudoAttrs.replace(/\/\s*$/, '')), hijos: [] };
      padre.hijos.push(el);
      if (CRUDOS.has(tag) && !autoCerrado) {
        const resto = html.slice(re.lastIndex);
        const f = new RegExp(`</${tag}\\s*>`, 'i').exec(resto);
        const fin = f ? f.index : resto.length;
        el.hijos.push({ t: 'x', texto: resto.slice(0, fin) });
        re.lastIndex += fin + (f ? f[0].length : 0);
      } else if (!VACIOS.has(tag) && !autoCerrado) {
        pila.push(el);
      }
    } else if (m[0] !== '<') {
      pila[pila.length - 1].hijos.push({ t: 'x', texto: decodificarEntidades(m[0]) });
    }
  }
  return raiz;
}

function buscar(nodo: Elemento, tag: string): Elemento | null {
  for (const h of nodo.hijos) {
    if (h.t !== 'e') continue;
    if (h.tag === tag) return h;
    const dentro = buscar(h, tag);
    if (dentro) return dentro;
  }
  return null;
}

function textoPlano(nodo: Nodo): string {
  if (nodo.t === 'x') return nodo.texto;
  if (DESCARTAR.has(nodo.tag)) return '';
  return nodo.hijos.map(textoPlano).join('');
}

const lang = (n: Nodo) => (n.t === 'e' ? (n.attrs.lang ?? '').toLowerCase().split('-')[0] : '');

/** ¿Se descarta este elemento? (no es contenido, está oculto, es el gemelo en español o es un índice de anclas) */
function descartable(el: Elemento, hermanos: Nodo[]): boolean {
  if (DESCARTAR.has(el.tag)) return true;
  if (el.attrs['aria-hidden'] === 'true' || 'hidden' in el.attrs) return true;
  if (lang(el) === 'es') {
    // Es el gemelo si el elemento anterior (sin contar espacios) es el mismo tipo de elemento en inglés.
    const i = hermanos.indexOf(el);
    let k = i - 1;
    while (k >= 0 && (hermanos[k] as Nodo).t === 'x' && !(hermanos[k] as Texto).texto.trim()) k--;
    const previo = k >= 0 ? hermanos[k] : null;
    if (previo && previo.t === 'e' && previo.tag === el.tag && lang(previo) === 'en') return true;
  }
  if (el.tag === 'li') {
    // Un elemento de lista que es solo un enlace a un ancla de la misma página (entrada de un índice mezclado con otros enlaces).
    const hijos = el.hijos.filter((h) => !(h.t === 'x' && !h.texto.trim()));
    const unico = hijos.length === 1 ? hijos[0] : null;
    if (unico && unico.t === 'e' && unico.tag === 'a' && (unico.attrs.href ?? '').startsWith('#')) return true;
  }
  if (el.tag === 'nav') {
    const enlaces: string[] = [];
    const juntar = (n: Nodo) => {
      if (n.t !== 'e') return;
      if (n.tag === 'a') enlaces.push(n.attrs.href ?? '');
      n.hijos.forEach(juntar);
    };
    juntar(el);
    if (enlaces.length > 0 && enlaces.every((h) => h.startsWith('#'))) return true;
  }
  return false;
}

function absoluta(href: string, ruta: string, origen: string): string | null {
  const h = href.trim();
  if (!h || h.startsWith('#') || /^(javascript|data|vbscript):/i.test(h)) return null;
  try {
    return new URL(h, origen + ruta).href;
  } catch {
    return null;
  }
}

const compactar = (t: string) => t.replace(/[ \t\r\n\f]+/g, ' ');
const limpiarLinea = (t: string) => t.replace(/[ \t]+\n/g, '\n').replace(/[ \t]+/g, ' ').trim();

/** Rodea con `marca` lo que hay dentro sin meter los espacios del borde en el énfasis. */
function enfatizar(t: string, marca: string): string {
  if (!t.trim()) return t;
  return `${/^\s*/.exec(t)![0]}${marca}${t.trim()}${marca}${/\s*$/.exec(t)![0]}`;
}

/** Contenido en línea (texto, enlaces, énfasis, código, imágenes) de una lista de nodos. */
function enLinea(nodos: Nodo[], c: Ctx): string {
  let s = '';
  for (const n of nodos) {
    if (n.t === 'x') {
      s += compactar(n.texto);
      continue;
    }
    if (descartable(n, nodos)) continue;
    switch (n.tag) {
      case 'br':
        s += '  \n';
        break;
      case 'a': {
        const texto = enLinea(n.hijos, c).trim();
        const url = absoluta(n.attrs.href ?? '', c.ruta, c.origen);
        if (!texto) break;
        // El texto del enlace puede ser una imagen ya escrita en Markdown: ahí no se escapan los corchetes.
        const rotulo = texto.startsWith('![') ? texto : texto.replace(/\]/g, '\\]');
        s += url ? `[${rotulo}](${url.replace(/\)/g, '%29')})` : texto;
        break;
      }
      case 'strong':
      case 'b':
        s += enfatizar(enLinea(n.hijos, c), '**');
        break;
      case 'em':
      case 'i':
        s += enfatizar(enLinea(n.hijos, c), '*');
        break;
      case 'code': {
        const t = textoPlano(n).replace(/\s+/g, ' ').trim();
        if (!t) break;
        const marca = t.includes('`') ? '``' : '`';
        s += `${marca}${t}${marca}`;
        break;
      }
      case 'img': {
        const alt = (n.attrs.alt ?? '').trim();
        const url = absoluta(n.attrs.src ?? '', c.ruta, c.origen);
        if (alt && url) s += `![${alt.replace(/\]/g, '\\]')}](${url.replace(/\)/g, '%29')})`;
        break;
      }
      default:
        s += enLinea(n.hijos, c); // span, time, small, label, sup… transparentes
    }
  }
  return s;
}

function celda(nodos: Nodo[], c: Ctx) {
  return limpiarLinea(enLinea(nodos, c)).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
}

function tabla(el: Elemento, c: Ctx): string {
  const filas: string[][] = [];
  let titulo = '';
  const recorrer = (nodo: Elemento) => {
    for (const h of nodo.hijos) {
      if (h.t !== 'e' || descartable(h, nodo.hijos)) continue;
      if (h.tag === 'caption') titulo = limpiarLinea(enLinea(h.hijos, c));
      else if (h.tag === 'tr') {
        const celdas = h.hijos.filter((x): x is Elemento => x.t === 'e' && (x.tag === 'td' || x.tag === 'th') && !descartable(x, h.hijos));
        filas.push(celdas.map((x) => celda(x.hijos, c)));
      } else recorrer(h); // thead, tbody, tfoot
    }
  };
  recorrer(el);
  if (!filas.length) return titulo;
  const ancho = Math.max(...filas.map((f) => f.length));
  const fila = (cs: string[]) => `| ${Array.from({ length: ancho }, (_, i) => cs[i] ?? '').join(' | ')} |`;
  // Markdown pide encabezado: la primera fila lo hace (en el museo siempre es de <th>).
  const [primera, ...resto] = filas;
  const lineas = [fila(primera), `| ${Array.from({ length: ancho }, () => '---').join(' | ')} |`, ...resto.map(fila)];
  return (titulo ? `**${titulo}**\n\n` : '') + lineas.join('\n');
}

function lista(el: Elemento, c: Ctx, sangria: string): string[] {
  const ordenada = el.tag === 'ol';
  let n = parseInt(el.attrs.start ?? '1', 10) || 1;
  const salida: string[] = [];
  for (const li of el.hijos) {
    if (li.t !== 'e' || li.tag !== 'li' || descartable(li, el.hijos)) continue;
    const marca = ordenada ? `${n++}.` : '-';
    const relleno = ' '.repeat(marca.length + 1);
    // Lo que va en línea forma el texto del elemento; las listas hijas se anidan con sangría; pre y tabla, como bloque.
    let texto = '';
    const anidadas: string[] = [];
    const extra: string[] = [];
    let buf: Nodo[] = [];
    const vaciar = () => {
      const t = limpiarLinea(enLinea(buf, c));
      if (t) texto += (texto ? ' ' : '') + t;
      buf = [];
    };
    for (const h of li.hijos) {
      if (h.t === 'e' && !descartable(h, li.hijos) && (h.tag === 'ul' || h.tag === 'ol')) {
        vaciar();
        anidadas.push(...lista(h, c, sangria + relleno));
      } else if (h.t === 'e' && !descartable(h, li.hijos) && (h.tag === 'pre' || h.tag === 'table')) {
        vaciar();
        extra.push(...bloques([h], c).map((b) => b.split('\n').map((l) => sangria + relleno + l).join('\n')));
      } else if (h.t === 'e' && (h.tag === 'p' || h.tag === 'div')) {
        // Un párrafo dentro del elemento es otro trozo de texto: sin esto quedaba pegado al enlace de antes
        // («…photography)12 pieces», revisión limpia del 9-nov).
        vaciar();
        buf.push(h);
        vaciar();
      } else buf.push(h);
    }
    vaciar();
    const [primera, ...otras] = texto.split('\n');
    salida.push(`${sangria}${marca} ${primera}${otras.map((l) => `\n${sangria}${relleno}${l.trim()}`).join('')}`.trimEnd());
    salida.push(...anidadas, ...extra);
  }
  return salida;
}

function bloquePre(el: Elemento): string {
  const codigo = buscar(el, 'code');
  const texto = textoPlano(codigo ?? el).replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const idioma = /(?:^|\s)language-([\w+-]+)/.exec(codigo?.attrs.class ?? el.attrs.class ?? '')?.[1] ?? '';
  let valla = '```';
  while (texto.includes(valla)) valla += '`';
  return `${valla}${idioma}\n${texto}\n${valla}`;
}

/** Convierte nodos hermanos en bloques de Markdown (cada bloque, un párrafo, lista, tabla…). */
function bloques(nodos: Nodo[], c: Ctx): string[] {
  const salida: string[] = [];
  let buf: Nodo[] = [];
  const vaciar = () => {
    const t = limpiarLinea(enLinea(buf, c));
    if (t) salida.push(t);
    buf = [];
  };
  for (const n of nodos) {
    if (n.t === 'x' || !BLOQUES.has(n.tag)) {
      buf.push(n); // texto y elementos en línea; enLinea descarta lo que no es contenido
      continue;
    }
    if (descartable(n, nodos)) continue;
    vaciar();
    switch (n.tag) {
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
        const t = limpiarLinea(enLinea(n.hijos, c)).replace(/\s*\n\s*/g, ' ');
        if (t) salida.push(`${'#'.repeat(Math.min(parseInt(n.tag[1], 10), 4))} ${t}`);
        break;
      }
      case 'ul':
      case 'ol': {
        const items = lista(n, c, '');
        if (items.length) salida.push(items.join('\n'));
        break;
      }
      case 'pre':
        salida.push(bloquePre(n));
        break;
      case 'table':
        salida.push(tabla(n, c));
        break;
      case 'hr':
        salida.push('---');
        break;
      case 'blockquote': {
        const dentro = bloques(n.hijos, c).join('\n\n');
        if (dentro) salida.push(dentro.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'));
        break;
      }
      case 'p':
      case 'figcaption':
      case 'summary':
      case 'dt':
      case 'caption': {
        const t = limpiarLinea(enLinea(n.hijos, c));
        if (t) salida.push(t);
        break;
      }
      default:
        salida.push(...bloques(n.hijos, c)); // div, section, header, figure, nav, li suelto…
    }
  }
  vaciar();
  return salida.filter(Boolean);
}

export type OpcionesMd = { ruta: string; origen?: string };

/** Título de la página (la etiqueta `<title>` sin el sufijo « · Agent Field Trip»). */
export function tituloDePagina(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const t = decodificarEntidades(m?.[1] ?? '').replace(/\s+/g, ' ').trim();
  return t.endsWith(SUFIJO_SITIO) ? t.slice(0, -SUFIJO_SITIO.length).trim() : t;
}

/**
 * Página HTML exportada → Markdown con frontmatter (`title`, `canonical`). Empieza con `# <título>`: el h1 del `<main>`
 * (se sube al principio si lo antecede una etiqueta o una miga de pan) o, si no hay, el `<title>`.
 * Devuelve null si la página no trae `<main>` o no tiene texto.
 */
export function htmlAMarkdown(html: string, { ruta, origen = ORIGEN }: OpcionesMd): string | null {
  const ini = html.search(/<main[\s>]/i);
  const fin = html.toLowerCase().lastIndexOf('</main>');
  if (ini < 0 || fin < ini) return null;
  const principal = parsear(html.slice(ini, fin + 7));
  const bloquesMd = bloques(principal.hijos, { origen, ruta });
  if (!bloquesMd.length) return null;

  const titulo = tituloDePagina(html);
  const i = bloquesMd.findIndex((b) => b.startsWith('# '));
  let cuerpo: string[];
  let tituloMd: string;
  if (i >= 0) {
    tituloMd = bloquesMd[i].slice(2);
    cuerpo = [bloquesMd[i], ...bloquesMd.filter((_, j) => j !== i)];
  } else {
    tituloMd = titulo || 'Agent Field Trip';
    cuerpo = [`# ${tituloMd}`, ...bloquesMd];
  }
  const front = `---\ntitle: ${JSON.stringify(titulo || tituloMd)}\ncanonical: ${JSON.stringify(origen + ruta)}\n---`;
  return `${front}\n\n${cuerpo.join('\n\n').replace(/\n{3,}/g, '\n\n')}\n`;
}
