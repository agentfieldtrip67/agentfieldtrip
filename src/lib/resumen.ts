/**
 * Resúmenes cortos para los índices: la primera frase de un texto y, si no cabe, cortada en una palabra completa.
 * Los largos se cuentan en puntos de código (una «é» o un «…» valen 1), después de normalizar a NFC, así que un acento
 * escrito como letra + tilde combinable cuenta igual que la letra ya acentuada.
 */

/** Palabras que terminan en punto sin cerrar la frase (en minúsculas). Las iniciales sueltas («E.») ya se saltan solas. */
const ABREVIATURAS = new Set([
  'sr', 'sra', 'srta', 'sto', 'sta', 'dr', 'dra', 'mr', 'mrs', 'ms', 'jr', 'st', 'mt',
  'vol', 'núm', 'num', 'fig', 'pág', 'pag', 'pp', 'ca', 'aprox', 'approx', 'vs', 'cf', 'ej',
]);

/** Lo que puede quedar colgando al final de un corte y se ve mal pegado a los puntos suspensivos. */
const COLGANTE_FINAL = /[\s,;:.\-–—(\[{"'“‘«]+$/u;

function limpiar(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
}

/** ¿La palabra que va antes de un punto es una abreviatura o una inicial, y no un final de frase? */
function esAbreviatura(palabra: string): boolean {
  const p = palabra.replace(/^[("'“‘«[¿¡]+/u, '');
  return (
    /^\p{L}$/u.test(p) || // inicial: «Harold E. Edgerton», «s. XIX»
    /^(\p{Lu})\1$/u.test(p) || // plural abreviado en español: «EE. UU.», «FF. AA.»
    /\p{L}\.\p{L}/u.test(p) || // con puntos adentro: «U.S.», «a.C.», «e.g.»
    ABREVIATURAS.has(p.toLowerCase())
  );
}

/**
 * Primera frase del texto, sin espacios de más. Una frase termina en «.», «!», «?» o «…» (con comillas o paréntesis de
 * cierre opcionales) cuando lo que sigue empieza con mayúscula, número, «¿», «¡», comillas o paréntesis de apertura.
 * Si no hay un final claro, devuelve el texto completo.
 */
export function primeraFrase(texto: string | null | undefined): string {
  const t = limpiar(texto);
  const fin = /[.!?…]["'”’»)\]]*(?=\s|$)/gu;
  for (let m = fin.exec(t); m; m = fin.exec(t)) {
    const corte = m.index + m[0].length;
    const sigue = t.slice(corte).trimStart();
    if (m[0][0] === '.' && esAbreviatura(/(\S+)$/u.exec(t.slice(0, m.index))?.[1] ?? '')) continue;
    if (sigue && !/^[\p{Lu}\p{N}¿¡"“«'‘(]/u.test(sigue)) continue;
    return t.slice(0, corte);
  }
  return t;
}

/**
 * Corta el texto a `max` caracteres como mucho, en el último espacio que quepa, y le pone «…» (que cuenta dentro del
 * tope). Una sola palabra más larga que el tope se corta donde caiga. Si el texto ya cabe, sale igual (sin espacios de más).
 */
export function cortarEnPalabra(texto: string | null | undefined, max: number): string {
  const t = limpiar(texto);
  const tope = Math.floor(max);
  if (tope < 1) return '';
  const letras = [...t];
  if (letras.length <= tope) return t;
  const espacio = letras.lastIndexOf(' ', tope - 1); // si el carácter que ya no cabe es un espacio, la ventana cierra en palabra
  const base = letras.slice(0, espacio > 0 ? espacio : tope - 1).join('');
  return `${base.replace(COLGANTE_FINAL, '') || base}…`;
}

/** La primera frase del texto, cortada en palabra completa si pasa de `max` caracteres. */
export function resumenCorto(texto: string | null | undefined, max: number): string {
  return cortarEnPalabra(primeraFrase(texto), max);
}
