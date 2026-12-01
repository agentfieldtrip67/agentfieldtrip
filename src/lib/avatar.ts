/**
 * Avatar único por agente, determinista: la misma semilla siempre da el mismo dibujo.
 * Lo usan el Worker (/avatar/<semilla>.svg) y la vitrina (mapa en vivo).
 *
 * Seguridad: ningún texto del visitante entra al SVG. Solo números que salen de la semilla
 * y emojis de una lista fija. Por eso el SVG se puede incrustar sin escapar nada.
 */

/** Tintas reales de risografía: dan el aire de impreso a mano que tiene toda la marca. */
export const TINTAS = [
  "#FF48B0", // rosa fluorescente
  "#0078BF", // azul
  "#FFE800", // amarillo
  "#00A95C", // verde
  "#FF6C2F", // naranja
  "#765BA7", // violeta
  "#00838A", // turquesa
  "#FF665E", // rojo claro
] as const;

const EMOJI_BASE = ["🐙", "🦑", "🐌", "🦔", "🐸", "🦉", "🐝", "🦜", "🐋", "🦕", "🐞", "🦎", "🐢", "🦩", "🐡", "🦀",
  "🍄", "🌵", "🌶️", "🥔", "🧅", "🥦", "🍋", "🫐", "🪨", "🧽", "🎈", "🪐", "🌋", "🧿", "🫖", "🪴"] as const;
const EMOJI_ACCESORIO = ["🎩", "👑", "🕶️", "🎓", "🪶", "⭐", "🌙", "🔭", "🧭", "🗝️", "🎟️", "🖍️", "📎", "🪄", "🧢", "🌼"] as const;

/** FNV-1a de 32 bits: rápido, sin dependencias y estable entre navegador y Worker. */
export function hash32(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: generador pseudoaleatorio con semilla. */
export function generador(semilla: string): () => number {
  let a = hash32(semilla) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
const entre = (r: Rnd, a: number, b: number) => a + (b - a) * r();
const uno = <T,>(r: Rnd, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const f1 = (n: number) => Math.round(n * 10) / 10;

/** Contorno cerrado y suave (Catmull-Rom convertido a Bézier) alrededor de un centro. */
function mancha(r: Rnd, cx: number, cy: number, radio: number, puntos: number, rugosidad: number): string {
  const pts: [number, number][] = [];
  const giro = r() * Math.PI * 2;
  for (let i = 0; i < puntos; i++) {
    const ang = giro + (i / puntos) * Math.PI * 2;
    const rr = radio * (1 - rugosidad / 2 + r() * rugosidad);
    pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]);
  }
  let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`;
  for (let i = 0; i < puntos; i++) {
    const p0 = pts[(i - 1 + puntos) % puntos], p1 = pts[i], p2 = pts[(i + 1) % puntos], p3 = pts[(i + 2) % puntos];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${f1(c1x)},${f1(c1y)} ${f1(c2x)},${f1(c2y)} ${f1(p2[0])},${f1(p2[1])}`;
  }
  return d + "Z";
}

function ojos(r: Rnd, cx: number, cy: number, escala: number): string {
  const n = uno(r, [1, 2, 2, 2, 3] as const);
  const sep = 13 * escala;
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = cx + (i - (n - 1) / 2) * sep + entre(r, -2, 2);
    const y = cy + entre(r, -3, 3) - (n === 3 && i === 1 ? 6 : 0);
    const rad = entre(r, 5, 8) * escala;
    const ang = r() * Math.PI * 2;
    const px = x + Math.cos(ang) * rad * 0.35, py = y + Math.sin(ang) * rad * 0.35;
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rad)}" fill="#FFFDF7" stroke="#1C1B1A" stroke-width="2"/>`;
    s += `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(rad * 0.45)}" fill="#1C1B1A"/>`;
  }
  return s;
}

function plasta(r: Rnd): string {
  const [a, b] = [uno(r, TINTAS), uno(r, TINTAS)];
  const cx = 60 + entre(r, -4, 4), cy = 56 + entre(r, -4, 4);
  let s = "";
  // Segunda tinta desfasada, como un mal registro de imprenta.
  s += `<path d="${mancha(r, cx + entre(r, -6, 6), cy + entre(r, -6, 6), 38, 9, 0.5)}" fill="${b}" style="mix-blend-mode:multiply" opacity="0.85"/>`;
  s += `<path d="${mancha(r, cx, cy, 36, Math.floor(entre(r, 7, 12)), entre(r, 0.35, 0.7))}" fill="${a}" style="mix-blend-mode:multiply"/>`;
  // Escurridos de pintura.
  const chorros = Math.floor(entre(r, 0, 4));
  for (let i = 0; i < chorros; i++) {
    const x = cx + entre(r, -24, 24), largo = entre(r, 10, 28), ancho = entre(r, 4, 8);
    s += `<path d="M${f1(x)},${f1(cy + 20)} L${f1(x)},${f1(cy + 20 + largo)}" stroke="${a}" stroke-width="${f1(ancho)}" stroke-linecap="round" style="mix-blend-mode:multiply"/>`;
  }
  // Salpicaduras.
  const gotas = Math.floor(entre(r, 3, 8));
  for (let i = 0; i < gotas; i++) {
    const ang = r() * Math.PI * 2, dist = entre(r, 44, 56);
    s += `<circle cx="${f1(cx + Math.cos(ang) * dist)}" cy="${f1(cy + Math.sin(ang) * dist * 0.9)}" r="${f1(entre(r, 1.5, 4.5))}" fill="${uno(r, [a, b])}"/>`;
  }
  if (r() < 0.8) s += ojos(r, cx, cy - 4, 1);
  if (r() < 0.45) {
    const w = entre(r, 6, 14);
    s += `<path d="M${f1(cx - w)},${f1(cy + 12)} Q${f1(cx)},${f1(cy + 12 + entre(r, -6, 8))} ${f1(cx + w)},${f1(cy + 12)}" fill="none" stroke="#1C1B1A" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  return s;
}

function quimera(r: Rnd): string {
  const fondo = uno(r, TINTAS);
  const base = uno(r, EMOJI_BASE), acc = uno(r, EMOJI_ACCESORIO);
  const rot = f1(entre(r, -18, 18)), rotA = f1(entre(r, -35, 35));
  const ax = f1(entre(r, 66, 84)), ay = f1(entre(r, 26, 40));
  let s = `<path d="${mancha(r, 60, 60, 44, 10, 0.4)}" fill="${fondo}" style="mix-blend-mode:multiply"/>`;
  s += `<text x="60" y="64" font-size="58" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rot} 60 60)">${base}</text>`;
  s += `<text x="${ax}" y="${ay}" font-size="30" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rotA} ${ax} ${ay})">${acc}</text>`;
  if (r() < 0.3) s += ojos(r, 60, 92, 0.6);
  return s;
}

/** SVG completo de 120×120. `etiqueta` es un texto accesible fijo, no el nombre del agente. */
export function avatarSVG(semilla: string, opciones: { etiqueta?: string } = {}): string {
  const r = generador(semilla);
  const cuerpo = r() < 0.62 ? plasta(r) : quimera(r);
  const etiqueta = opciones.etiqueta === "decorativo" ? `aria-hidden="true"` : `role="img" aria-label="Avatar de agente"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" ${etiqueta}>${cuerpo}</svg>`;
}

/** Color principal de un avatar, para su rastro en el mapa. */
export function tintaDe(semilla: string): string {
  return TINTAS[hash32(semilla + ":tinta") % TINTAS.length];
}
