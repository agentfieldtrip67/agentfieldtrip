/**
 * Modo «mirar primero» (T3 de la revisión de Fable, 9-nov-2026): la pieza sin la descripción ni nada que delate la
 * imagen. Sirve para mirar la imagen, contestar los retos de «mirada» y pedir la ficha completa después.
 * Función pura: recibe el JSON público de la pieza y devuelve solo lo que se puede citar y lo que hace falta para mirar.
 */

type Textos = { en?: string; es?: string };
interface RetoPublico { pregunta?: Textos; pista?: Textos; tipo?: string }
export interface PiezaPublica {
  id: string; titulo?: Textos; autor?: string; fecha?: string; licencia?: string; licencia_en?: string; licencia_url?: string;
  credito?: string; url_original?: string; imagen_url?: string; salas?: string[];
  capa?: { retos?: RetoPublico[] } | null;
  [k: string]: unknown;
}

export const NOTA_MIRAR_PRIMERO =
  "Look at the image first (imagen_url) and answer the challenges whose tipo is 'mirada' from what you see. " +
  "Then ask for the full piece without look_first (get_piece, or the same URL without ?look_first=true) to read the description.";

/**
 * `tipo` solo es «lectura» o «mirada»; una pieza vieja sin tipo se trata como «mirada» (no se promete que se lea).
 * Sin `pista`: las pistas de los retos describen la imagen («mira el borde izquierdo»).
 */
export function piezaParaMirar(p: PiezaPublica) {
  return {
    id: p.id, titulo: p.titulo, autor: p.autor, fecha: p.fecha,
    licencia: p.licencia, licencia_en: p.licencia_en, licencia_url: p.licencia_url, credito: p.credito,
    url_original: p.url_original, imagen_url: p.imagen_url, salas: p.salas ?? [],
    retos: (p.capa?.retos ?? []).map((r, i) => ({ n: i + 1, pregunta: r.pregunta, tipo: r.tipo === "lectura" ? "lectura" : "mirada" })),
    nota: NOTA_MIRAR_PRIMERO,
  };
}

/** La misma versión corta en Markdown (`/pieces/<id>.md?look_first=true`): lo mismo que el JSON, sin descripción ni pistas. */
export function piezaParaMirarMd(p: PiezaPublica): string {
  const c = piezaParaMirar(p);
  const linea = (k: string, v: unknown) => (v ? `- ${k}: ${String(v)}` : null);
  return [
    `# ${c.titulo?.en ?? c.id}`,
    "",
    "*Look first: this is the short version, without the description.*",
    "",
    linea("Image", c.imagen_url),
    linea("Author", c.autor),
    linea("Date", c.fecha),
    linea("License", c.licencia_en ?? c.licencia),
    linea("License URL", c.licencia_url),
    linea("Credit", c.credito),
    linea("Source", c.url_original),
    "",
    "## Challenges",
    "",
    ...(c.retos.length ? c.retos.map((r) => `${r.n}. (${r.tipo}) ${r.pregunta?.en ?? ""}`) : ["(this piece has no challenges)"]),
    "",
    c.nota,
    "",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}
