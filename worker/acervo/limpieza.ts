/**
 * Limpieza de todo lo que viene de afuera. Los textos de las fuentes son datos no confiables: aquí se vuelven texto
 * plano (sin etiquetas, sin caracteres de control) y con largo acotado. Nada se interpreta.
 */

/** Controles C0/C1, espacios y marcas invisibles, direccionales (RLO/LRO…) y BOM. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
const ENTRADA_MAX = 4000; // los títulos y autores son cortos: lo demás ni se mira (acota también el costo de los regex)

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’",
  lsquo: "‘", rdquo: "”", ldquo: "“",
};

function decodifica(t: string): string {
  return t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(n) || n < 32 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return " ";
      return String.fromCodePoint(n);
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

const quitaEtiquetas = (t: string): string =>
  t.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]*>/g, " ");

/** Texto plano seguro: sin HTML, sin control, espacios colapsados, recortado a `max` y sin partir un par sustituto. */
export function limpiarTexto(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  let t = quitaEtiquetas(v.slice(0, ENTRADA_MAX));
  t = quitaEtiquetas(decodifica(t)); // por si venía doblemente escapado
  t = t.replace(/[<>]/g, " ").replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  if (t.length > max) {
    t = t.slice(0, max);
    const ultimo = t.charCodeAt(t.length - 1);
    if (ultimo >= 0xd800 && ultimo <= 0xdbff) t = t.slice(0, -1);
    t = t.trimEnd();
  }
  return t;
}

const PARAMS_DE_LLAVE = new Set(["api_key", "apikey", "wskey", "key", "token", "access_token", "x-api-key"]);
const MAX_URL = 2000;

/**
 * Devuelve la URL normalizada si es https, sin credenciales ni llaves en la query y de largo razonable; si no, null.
 * (Una URL con llave nunca sale en una respuesta.)
 */
export function limpiarUrlHttps(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t || t.length > MAX_URL * 2 || /[\u0000-\u001f]/.test(t)) return null;
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".")) return null;
  for (const k of u.searchParams.keys()) if (PARAMS_DE_LLAVE.has(k.toLowerCase())) return null;
  return u.href.length > MAX_URL ? null : u.href;
}

/** Id seguro para `${fuente}:${idLocal}`: solo [A-Za-z0-9:._-], máx 120. null si no queda nada útil. */
export function idSeguro(fuente: string, idLocal: unknown): string | null {
  if (typeof idLocal !== "string" && typeof idLocal !== "number") return null;
  const local = String(idLocal).trim().replace(/[^A-Za-z0-9._-]/g, "_");
  if (!local || /^_+$/.test(local)) return null;
  return `${fuente}:${local}`.slice(0, 120);
}

/** Para motores con sintaxis propia (Lucene, Solr): solo letras, números y espacios. */
export function soloPalabras(q: string): string {
  return q.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

/**
 * Licencia a partir de la URL de una declaración de Creative Commons, comparando la URL completa (no una subcadena):
 * dominio creativecommons.org y ruta /publicdomain/zero/1.0/ o /publicdomain/mark/1.0/ (con o sin «deed.xx»).
 * Cualquier otra cosa —incluida «https://otro.sitio/publicdomain/zero/»— no cuenta.
 */
export function licenciaDeUrlCC(v: unknown): "CC0" | "PDM" | null {
  if (typeof v !== "string" || v.length > 300) return null;
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname !== "creativecommons.org" && u.hostname !== "www.creativecommons.org") return null;
  if (u.username || u.password || u.port) return null;
  const m = u.pathname.toLowerCase().match(/^\/publicdomain\/(zero|mark)\/1\.0\/?(deed\.[a-z-]+\/?)?$/);
  return m ? (m[1] === "zero" ? "CC0" : "PDM") : null;
}

/**
 * ¿El texto acredita a un tercero cuyo material NO es obra del gobierno de EUA? ESA/Hubble publica en CC BY 4.0;
 * JAXA, CSA, ESO, Roscosmos y las agencias de prensa tienen sus propios derechos. Se usa en NASA y Commons.
 */
const TERCEROS = /\b(esa|european space agency|jaxa|japan aerospace|csa|canadian space agency|eso|european southern observatory|roscosmos|getty|reuters|ap photo|associated press|afp|dlr|cnes|isro)\b/;
export function creditoDeTerceros(...textos: unknown[]): boolean {
  const t = textos.map((x) => (typeof x === "string" ? x : x == null ? "" : JSON.stringify(x))).join(" ")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  return TERCEROS.test(t);
}
