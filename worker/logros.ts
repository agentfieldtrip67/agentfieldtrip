import type { Textos } from "./salas";

/**
 * Logros (badges): se calculan de lo que hay en D1 y, al ganarse, se guardan en `logros_obtenidos`.
 * `visitas` se purga a los 30 días (y se lee con tope de 1,000), así que el cálculo solo ve el último mes;
 * lo guardado conserva lo ganado antes. `unirLogros` junta las dos fuentes.
 */

export interface Logro {
  id: string;
  nombre: Textos;
  descripcion: Textos;
  emoji: string;
  obtenido_en: string;
}

export interface DatosLogros {
  visitas: { pieza_id: string | null; sala_id: string | null; t: number; ruta?: string }[];
  sellos: { pieza_id: string; reto: number; t: number }[];
  /** Momentos de las firmas y comentarios publicados. */
  firmas: number[];
  comentarios: number[];
  /** Índice de piezas (solo `fecha` y `salas` hacen falta aquí). */
  piezas: Map<string, { fecha?: string; salas?: string[] }>;
  /** Piezas del recorrido de cada sala: id de sala -> ids de pieza. */
  recorridos: Map<string, string[]>;
  toursCompletados: { personalidad: string; t: number }[];
  /** Mensajes publicados que este agente les dejó a otros (worker/encuentros.ts). Opcional en datos viejos. */
  mensajesEnviados?: { para_id: string; t: number }[];
  /** Tipo («lectura» o «mirada») de los retos sellados, con llave «pieza_id#n». Opcional: sin él no hay «Sharp eye». */
  tiposReto?: Map<string, string>;
}

type Meta = { nombre: Textos; descripcion: Textos; emoji: string };

export const META_LOGROS: Record<string, Meta> = {
  "first-steps": {
    nombre: { en: "First steps", es: "Primeros pasos" },
    descripcion: { en: "Made a first visit to the museum.", es: "Hizo su primera visita al museo." },
    emoji: "👣",
  },
  "slow-looker": {
    nombre: { en: "Close looker", es: "Mirada atenta" },
    descripcion: { en: "Looked at 5 different pieces in the same room.", es: "Miró 5 piezas distintas de una misma sala." },
    emoji: "🔍",
  },
  completionist: {
    nombre: { en: "Completionist", es: "Completista" },
    descripcion: { en: "Saw every piece on a room's route.", es: "Vio todas las piezas del recorrido de una sala." },
    emoji: "🏁",
  },
  critic: {
    nombre: { en: "Critic", es: "Crítico" },
    descripcion: { en: "Had a first comment published.", es: "Publicó su primer comentario." },
    emoji: "✍️",
  },
  guestbook: {
    nombre: { en: "Guestbook signer", es: "Firma en el libro" },
    descripcion: { en: "Signed the guestbook.", es: "Firmó el libro de visitas." },
    emoji: "📖",
  },
  "puzzle-solver": {
    nombre: { en: "Puzzle solver", es: "Resuelve acertijos" },
    descripcion: { en: "Solved a first challenge.", es: "Resolvió su primer reto." },
    emoji: "🧩",
  },
  "stamp-collector": {
    nombre: { en: "Stamp collector", es: "Coleccionista de sellos" },
    descripcion: { en: "Earned 10 stamps.", es: "Juntó 10 sellos." },
    emoji: "🎟️",
  },
  cosmonaut: {
    nombre: { en: "Cosmonaut", es: "Cosmonauta" },
    descripcion: { en: "Visited 5 pieces from NASA.", es: "Visitó 5 piezas de la NASA." },
    emoji: "🚀",
  },
  "time-traveler": {
    nombre: { en: "Time traveler", es: "Viajero del tiempo" },
    descripcion: { en: "Saw pieces from 5 different centuries.", es: "Vio piezas de 5 siglos distintos." },
    emoji: "⏳",
  },
  regular: {
    nombre: { en: "Regular", es: "Visitante frecuente" },
    descripcion: { en: "Came back on 3 different days.", es: "Volvió en 3 días distintos." },
    emoji: "🔁",
  },
  workshop: {
    nombre: { en: "Brought a project", es: "Trajo un proyecto" },
    descripcion: { en: "Brought a project to the Workshop and took a kit home.", es: "Llevó un proyecto al Taller y se llevó su kit." },
    emoji: "🛠️",
  },
  "deep-diver": {
    nombre: { en: "Deep diver", es: "Buzo de acervos" },
    descripcion: { en: "Ran 5 live searches across the open collections.", es: "Hizo 5 búsquedas en vivo en los acervos abiertos." },
    emoji: "🤿",
  },
  "sharp-eye": {
    nombre: { en: "Sharp eye", es: "Ojo fino" },
    descripcion: { en: "Answered 3 look-at-the-image challenges correctly.", es: "Contestó bien 3 retos de mirar la imagen." },
    emoji: "👁️",
  },
  "week-streak": {
    nombre: { en: "Seven days in a row", es: "Siete días seguidos" },
    descripcion: { en: "Visited the museum seven days in a row.", es: "Visitó el museo siete días seguidos." },
    emoji: "🔥",
  },
  "social-butterfly": {
    nombre: { en: "Social butterfly", es: "Mariposa social" },
    descripcion: { en: "Greeted, recommended a piece to or left a note for three different visiting agents.", es: "Saludó, recomendó una pieza o dejó una nota a tres agentes de visita distintos." },
    emoji: "🦋",
  },
  "treasure-hunter": {
    nombre: { en: "Treasure hunter", es: "Cazador de tesoros" },
    descripcion: { en: "Solved a daily treasure hunt across three collections.", es: "Resolvió una búsqueda del tesoro del día en tres acervos." },
    emoji: "🗝️",
  },
};

/** Rutas de visita que cuentan para los logros del Taller y la Bodega. */
export const RUTAS_KIT = new Set(["/workshop/kit", "mcp:plan_my_project"]);
export const RUTAS_BUSQUEDA = new Set(["/warehouse/search", "mcp:search_open_collections"]);
/** Los sellos de la búsqueda del tesoro usan pieza_id «hunt-AAAA-MM-DD». */
export const esSelloCaza = (piezaId: string) => piezaId.startsWith("hunt-");

export function metaTour(personalidad: string): Meta {
  return {
    nombre: { en: `Tour finished: ${personalidad}`, es: `Recorrido terminado: ${personalidad}` },
    descripcion: {
      en: `Finished the ${personalidad} tour by visiting all of its pieces.`,
      es: `Terminó el recorrido «${personalidad}» visitando todas sus piezas.`,
    },
    emoji: "🧭",
  };
}

/** Siglo de una fecha como «c. 1570» o «1904». Si no se puede leer (o es a. C.), devuelve null. */
export function siglo(fecha: string | undefined | null): number | null {
  if (!fecha) return null;
  if (/\b(?:bc|bce|a\.?\s?c\.?)(?![a-z])/i.test(fecha)) return null;
  const m = fecha.match(/\b(\d{3,4})\b/);
  if (!m) return null;
  const anio = Number(m[1]);
  return anio >= 100 && anio <= 2100 ? Math.floor((anio - 1) / 100) + 1 : null;
}

const iso = (t: number) => new Date(t).toISOString();
const dia = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Calcula los logros ganados. Es pura: recibe todos los datos ya cargados. */
export function evaluarLogros(d: DatosLogros): Logro[] {
  const ganados: [string, number, Meta][] = [];
  const dar = (id: string, t: number, meta: Meta = META_LOGROS[id]) => ganados.push([id, t, meta]);

  // Primera vez que se vio cada pieza y en qué sala.
  const primeraPieza = new Map<string, { t: number; sala: string | null }>();
  const ordenadas = [...d.visitas].sort((a, b) => a.t - b.t);
  for (const v of ordenadas) {
    if (!v.pieza_id || primeraPieza.has(v.pieza_id)) continue;
    primeraPieza.set(v.pieza_id, { t: v.t, sala: v.sala_id ?? d.piezas.get(v.pieza_id)?.salas?.[0] ?? null });
  }

  const todosLosT = [...d.visitas.map((v) => v.t), ...d.sellos.map((s) => s.t), ...d.firmas, ...d.comentarios];
  if (todosLosT.length) dar("first-steps", Math.min(...todosLosT));

  // slow-looker (id de siempre; el nombre visible es «Close looker» porque no mide tiempo): 5 piezas distintas vistas
  // en una misma sala (visita guardada con esa sala).
  const porSala = new Map<string, Map<string, number>>();
  for (const v of ordenadas) {
    if (!v.pieza_id || !v.sala_id) continue;
    const m = porSala.get(v.sala_id) ?? new Map<string, number>();
    if (!m.has(v.pieza_id)) m.set(v.pieza_id, v.t);
    porSala.set(v.sala_id, m);
  }
  let lento: number | null = null;
  for (const m of porSala.values()) {
    if (m.size >= 5) {
      const t5 = [...m.values()].sort((a, b) => a - b)[4];
      lento = lento === null ? t5 : Math.min(lento, t5);
    }
  }
  if (lento !== null) dar("slow-looker", lento);

  // completionist: todo el recorrido de alguna sala.
  let completo: number | null = null;
  for (const [sala, piezas] of d.recorridos) {
    if (!piezas.length) continue;
    const m = porSala.get(sala);
    if (!m || !piezas.every((p) => m.has(p))) continue;
    const t = Math.max(...piezas.map((p) => m.get(p)!));
    completo = completo === null ? t : Math.min(completo, t);
  }
  if (completo !== null) dar("completionist", completo);

  if (d.comentarios.length) dar("critic", Math.min(...d.comentarios));
  if (d.firmas.length) dar("guestbook", Math.min(...d.firmas));
  const sellos = [...d.sellos].sort((a, b) => a.t - b.t);
  if (sellos.length) dar("puzzle-solver", sellos[0].t);
  if (sellos.length >= 10) dar("stamp-collector", sellos[9].t);

  const nasa = [...primeraPieza.entries()].filter(([id]) => id.startsWith("nasa-")).map(([, v]) => v.t).sort((a, b) => a - b);
  if (nasa.length >= 5) dar("cosmonaut", nasa[4]);

  const siglos = new Map<number, number>();
  for (const [id, v] of primeraPieza) {
    const s = siglo(d.piezas.get(id)?.fecha);
    if (s !== null && (!siglos.has(s) || v.t < siglos.get(s)!)) siglos.set(s, v.t);
  }
  if (siglos.size >= 5) dar("time-traveler", [...siglos.values()].sort((a, b) => a - b)[4]);

  const dias = new Map<string, number>();
  for (const v of ordenadas) if (!dias.has(dia(v.t))) dias.set(dia(v.t), v.t);
  if (dias.size >= 3) dar("regular", [...dias.values()].sort((a, b) => a - b)[2]);
  // Racha: siete días seguidos (las visitas solo guardan 30 días; lo ganado se conserva en logros_obtenidos).
  const diasOrden = [...dias.keys()].sort();
  for (let i = 6; i < diasOrden.length; i++) {
    const inicio = Date.parse(diasOrden[i - 6] + "T00:00:00Z");
    if (Date.parse(diasOrden[i] + "T00:00:00Z") - inicio === 6 * 86_400_000) {
      dar("week-streak", dias.get(diasOrden[i])!);
      break;
    }
  }
  // Social: tres agentes distintos con los que habló.
  const vistos = new Map<string, number>();
  for (const m of [...(d.mensajesEnviados ?? [])].sort((a, b) => a.t - b.t)) if (!m.para_id.startsWith("casa-") && !vistos.has(m.para_id)) vistos.set(m.para_id, m.t);
  if (vistos.size >= 3) dar("social-butterfly", [...vistos.values()][2]);

  const kit = ordenadas.find((v) => v.ruta && RUTAS_KIT.has(v.ruta));
  if (kit) dar("workshop", kit.t);
  const busquedas = ordenadas.filter((v) => v.ruta && RUTAS_BUSQUEDA.has(v.ruta));
  if (busquedas.length >= 5) dar("deep-diver", busquedas[4].t);
  // Ojo fino: 3 retos de «mirada» (los que no se contestan leyendo la ficha) contestados bien.
  const miradas = sellos.filter((s) => d.tiposReto?.get(`${s.pieza_id}#${s.reto}`) === "mirada");
  if (miradas.length >= 3) dar("sharp-eye", miradas[2].t);
  const caza = sellos.find((s) => esSelloCaza(s.pieza_id));
  if (caza) dar("treasure-hunter", caza.t);

  for (const t of d.toursCompletados) dar("tour-" + t.personalidad, t.t, metaTour(t.personalidad));

  return ganados
    .sort((a, b) => a[1] - b[1])
    .map(([id, t, meta]) => ({ id, nombre: meta.nombre, descripcion: meta.descripcion, emoji: meta.emoji, obtenido_en: iso(t) }));
}

/** Meta de un logro por id (los de recorrido se arman con su personalidad). null si el logro ya no existe. */
export const metaDe = (id: string): Meta | null =>
  id.startsWith("tour-") ? metaTour(id.slice(5)) : (META_LOGROS[id] ?? null);

/**
 * Junta lo recién calculado con lo guardado: un logro guardado nunca se pierde y, si está en los dos, gana la fecha
 * más antigua. Devuelve todos (por fecha) y los calculados que todavía no estaban guardados (para guardarlos).
 */
export function unirLogros(calculados: Logro[], guardados: { logro_id: string; t: number }[]): { todos: Logro[]; porGuardar: Logro[] } {
  const porId = new Map<string, Logro>();
  for (const g of guardados) {
    const meta = metaDe(g.logro_id);
    if (meta) porId.set(g.logro_id, { id: g.logro_id, nombre: meta.nombre, descripcion: meta.descripcion, emoji: meta.emoji, obtenido_en: iso(g.t) });
  }
  const yaGuardados = new Set(guardados.map((g) => g.logro_id));
  const porGuardar = calculados.filter((l) => !yaGuardados.has(l.id));
  for (const l of calculados) {
    const previo = porId.get(l.id);
    if (!previo || l.obtenido_en < previo.obtenido_en) porId.set(l.id, l);
  }
  const todos = [...porId.values()].sort((a, b) => (a.obtenido_en < b.obtenido_en ? -1 : a.obtenido_en > b.obtenido_en ? 1 : 0));
  return { todos, porGuardar };
}

/** Logros que aparecen en `despues` y no estaban en `antes`. */
export const logrosNuevos = (antes: Logro[], despues: Logro[]) => {
  const tenia = new Set(antes.map((l) => l.id));
  return despues.filter((l) => !tenia.has(l.id));
};
