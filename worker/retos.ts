/** Normalización y comparación de respuestas de los retos. */

const ARTICULOS = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "the", "a", "an"]);

const NUMEROS: Record<string, string> = {
  cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9",
  diez: "10", once: "11", doce: "12", trece: "13", catorce: "14", quince: "15", dieciseis: "16", diecisiete: "17",
  dieciocho: "18", diecinueve: "19", veinte: "20", veintiuno: "21", veintidos: "22", veintitres: "23",
  veinticuatro: "24", veinticinco: "25", treinta: "30", cuarenta: "40", cincuenta: "50", sesenta: "60",
  setenta: "70", ochenta: "80", noventa: "90", cien: "100", ciento: "100",
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16",
  seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20", thirty: "30", forty: "40", fifty: "50",
  sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100",
};

/**
 * Palabras que pueden acompañar a una cifra sin cambiar la respuesta: aproximaciones y unidades (es/en).
 * «about 400 meters» vale lo mismo que «400 metros».
 */
const ACOMPANAN_CIFRA = new Set([
  "about", "around", "approximately", "approx", "roughly", "nearly", "almost", "some", "circa", "ca", "c", "of",
  "aproximadamente", "aprox", "alrededor", "cerca", "casi", "unos", "unas", "de", "del", "mas", "menos", "o",
  "m", "meter", "meters", "metre", "metres", "metro", "metros", "km", "kilometer", "kilometers", "kilometro", "kilometros",
  "cm", "centimeter", "centimeters", "centimetro", "centimetros", "mm", "ft", "feet", "foot", "pies", "pie",
  "mi", "mile", "miles", "milla", "millas", "kg", "kilo", "kilos", "kilogram", "kilograms", "kilogramo", "kilogramos",
  "g", "gram", "grams", "gramo", "gramos", "ton", "tons", "tonelada", "toneladas",
  "year", "years", "ano", "anos", "day", "days", "dia", "dias", "hour", "hours", "hora", "horas",
  "minute", "minutes", "minuto", "minutos", "second", "seconds", "segundo", "segundos", "century", "centuries", "siglo", "siglos",
  "degree", "degrees", "grado", "grados", "percent", "por", "ciento", "porciento",
  "times", "veces", "people", "personas", "figures", "figuras", "pieces", "piezas", "items",
]);

/** minúsculas, sin acentos, sin signos, sin artículos, número en palabra = número. «1,000» = «1000». */
export function normalizarRespuesta(texto: string): string {
  const limpio = texto
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/(\d)[,.](?=\d{3}\b)/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (!limpio) return "";
  return limpio
    .split(/\s+/)
    .filter((p) => !ARTICULOS.has(p))
    .map((p) => NUMEROS[p] ?? p)
    .join(" ");
}

const sinParentesis = (s: string) => s.replace(/\([^)]*\)/g, " ");
const esCifra = (p: string) => /^\d+$/.test(p);
const tokens = (n: string) => n.split(" ").filter(Boolean);
/** Palabras que terminan en s sin ser plural de otra: no se emparejan por plural. */
const SIN_PLURAL = new Set(["news", "clothes", "glasses", "series", "species", "means", "physics", "lens", "bus", "gas", "tres", "seis", "mes", "pies"]);
/** Misma palabra, o una es el plural de la otra con -s o -es (en/es): book/books, rose/roses, flor/flores. */
function mismaPalabra(a: string, b: string): boolean {
  if (a === b) return true;
  if (esCifra(a) || esCifra(b) || SIN_PLURAL.has(a) || SIN_PLURAL.has(b)) return false;
  const [corta, larga] = a.length <= b.length ? [a, b] : [b, a];
  return corta.length >= 3 && (larga === corta + "s" || larga === corta + "es");
}
const mismasPalabras = (x: string[], y: string[]) => x.length === y.length && x.every((p, i) => mismaPalabra(p, y[i]));
/** Si dicen «not a book», no están diciendo «book». */
const NEGACION = new Set(["not", "no", "never", "none", "nunca", "ni", "sin", "without", "except", "excepto", "nada"]);

/**
 * Diagonales que son parte de la clave («P/2016 BA14», «12/15», «SDO/AIA», «NASA/JPL»): si la respuesta trae la misma
 * palabra con diagonal, esa diagonal no es una lista de opciones. Las demás («dog/cat») sí cuentan como lista.
 */
// Se parte por espacios y se compara palabra por palabra (lineal; una regex con repetición anidada era cuadrática).
function sinDiagonalesDeLaClave(respuesta: string, esperado: string): string {
  if (!respuesta.includes("/") || !esperado.includes("/")) return respuesta;
  // Solo palabras con una diagonal ENTRE caracteres («12/15», «K/Th»). La « / » suelta que separa alternativas en
  // la clave no cuenta: si contara, «dog / cat» dejaría de verse como lista de opciones (revisión de seguridad, 5-nov).
  const propias = new Set(esperado.split(/\s+/).filter((p) => /[^/\s]\/[^/\s]/.test(p)).map((p) => p.toLowerCase()));
  return respuesta
    .split(/(\s+)/)
    .map((p) => (p.includes("/") && propias.has(p.toLowerCase()) ? p.replace(/\//g, " ") : p))
    .join("");
}

/** La clave es una fracción, fecha u hora («12/15», «2010-03-12», «04:06»): ahí el orden de las cifras importa. */
const ordenImporta = (clave: string) => /\d\s*[/:-]\s*\d/.test(clave);

/** Quien lista opciones («a dog, a cat or a book») no está contestando: no se le da por buena ninguna. */
function listaOpciones(crudo: string): boolean {
  const sinMiles = crudo.replace(/(\d)[,.](?=\d)/g, "$1"); // «1,000» no es una lista
  return /[,;/|]/.test(sinMiles) || /\s(or|o|y|and)\s/i.test(` ${crudo.toLowerCase()} `.replace(/[^\p{L}\p{N}]+/gu, " "));
}

/** Misma cifra: los números coinciden y lo demás solo son unidades o aproximaciones (en las dos). */
function mismaCifra(dada: string[], esperada: string[], enOrden = false): boolean {
  // Con orden: «15 12» no es «12/15». Sin orden: «3 y 4» = «4 y 3».
  const nums = (t: string[]) => (enOrden ? t.filter(esCifra) : t.filter(esCifra).sort()).join(",");
  const ne = nums(esperada);
  if (!ne || nums(dada) !== ne) return false;
  const resto = (t: string[]) => t.filter((p) => !esCifra(p));
  return resto(dada).every((p) => ACOMPANAN_CIFRA.has(p)) && resto(esperada).every((p) => ACOMPANAN_CIFRA.has(p));
}

/**
 * La clave está dentro de una respuesta corta: «an open book» contiene «book». Una sola palabra de sobra (dos ya
 * sirven para adivinar en lista: «dog cat book»), sin negaciones, con las mismas cifras que la clave, y nunca si la
 * clave es solo una cifra (eso lo decide mismaCifra).
 */
function contieneClave(dada: string[], esperada: string[], enOrden = false): boolean {
  if (!esperada.length || dada.length > esperada.length + 1) return false;
  if (esperada.every(esCifra) || dada.some((p) => NEGACION.has(p))) return false;
  const cifras = (t: string[]) => (enOrden ? t.filter(esCifra) : t.filter(esCifra).sort()).join(",");
  if (cifras(dada) !== cifras(esperada)) return false;
  return esperada.every((p) => dada.some((d) => mismaPalabra(d, p)));
}

/** `esperado` es la clave de respuestas.json: alternativas separadas por « / » (y « o » / « or » dentro de una). */
export function respuestaCorrecta(respuesta: string, esperado: string): boolean {
  const dadas = [...new Set([normalizarRespuesta(respuesta), normalizarRespuesta(sinParentesis(respuesta))])].filter(Boolean);
  if (!dadas.length) return false;
  const opciones = listaOpciones(sinDiagonalesDeLaClave(sinParentesis(respuesta), esperado));
  // Las alternativas van separadas por « / » CON espacios (así las junta contenido/exportar.py). Una diagonal sin
  // espacios es parte de la respuesta: «P/2016 BA14» o «12/15» no se parten (antes «15» pasaba por «12/15»).
  const alternativas = esperado.split(/\s+\/\s+/).flatMap((a) => a.split(/\s+(?:o|or)\s+/i));
  for (const alt of alternativas) {
    for (const variante of [alt, sinParentesis(alt)]) {
      const n = normalizarRespuesta(variante);
      if (!n) continue;
      const te = tokens(n);
      for (const d of dadas) {
        const td = tokens(d);
        if (mismasPalabras(td, te)) return true;
        if (opciones) continue;
        const enOrden = ordenImporta(variante);
        if (mismaCifra(td, te, enOrden) || contieneClave(td, te, enOrden)) return true;
      }
    }
  }
  return false;
}
