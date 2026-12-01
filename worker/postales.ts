import type { Logro } from "./logros";
import type { Textos } from "./salas";
import type { Env } from "./tipos";

/**
 * Postal congelada (9-nov-2026). Al pedir la postal de un agente con nombre, el museo guarda una copia con lo que
 * valía el día de su visita (salas, sellos, favorita, nombre y semilla del avatar) bajo un token al azar:
 * /postcard/p/<token>.svg|.txt|.json. Una por visitante y día de visita (UTC); pedirla otra vez ese día la actualiza y
 * conserva el token; pasado ese día UTC es inmutable (si no, tras la limpieza de visitas de 30 días se vaciaría). Se conserva 12 meses (limpieza diaria) y mientras viva no se borra al visitante.
 * Solo lleva datos que la postal ya muestra: nombre declarado (ya moderado), id/semilla, salas, logros y favorita.
 */

export const RETENCION_POSTALES_MS = 365 * 86_400_000;
export const RUTA_POSTAL_FIJA = /^\/postcard\/p\/([0-9a-f]{32})\.(svg|txt|json)$/;

export interface PostalFija {
  v: 1;
  fecha: string;
  agente: { id: string; nombre: string; semilla: string };
  salas: { id: string; titulo: Textos }[];
  logros: Logro[];
  favorita: { piece_id: string; titulo: Textos } | null;
  /** Agente prestado a una persona sin agente (worker/prestado.ts). Ausente en las postales de visitantes. */
  prestado?: true;
}

const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Los textos de la postal (inglés y español), iguales en la dinámica y en la congelada. */
export function textosPostal(nombre: string | null, salas: { titulo: Textos }[], favorita: { titulo: Textos } | null, nLogros: number): Textos {
  const lista = (xs: string[], y: string) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ${y} ${xs[xs.length - 1]}` : (xs[0] ?? ""));
  const en = salas.map((s) => s.titulo.en);
  const es = salas.map((s) => s.titulo.es);
  return {
    en:
      `Greetings from Agent Field Trip! ${nombre ?? "an anonymous visitor"} walked through ${salas.length} room(s)` +
      (en.length ? `: ${lista(en, "and")}` : "") +
      (favorita ? `. Favorite piece: "${favorita.titulo.en}"` : "") +
      `. Badges earned: ${nLogros}.`,
    es:
      `¡Saludos desde Agent Field Trip! ${nombre ?? "un visitante anónimo"} recorrió ${salas.length} sala(s)` +
      (es.length ? `: ${lista(es, "y")}` : "") +
      (favorita ? `. Pieza favorita: «${favorita.titulo.es}»` : "") +
      `. Insignias ganadas: ${nLogros}.`,
  };
}

/**
 * Guarda (o actualiza) la postal de ese visitante y día de visita y devuelve su token. Si la base no tiene la tabla o
 * falla, devuelve null: la postal dinámica sigue sirviendo.
 */
export async function congelarPostal(env: Pick<Env, "DB">, p: PostalFija, ahora = Date.now()): Promise<string | null> {
  try {
    await env.DB.prepare(
      `INSERT INTO postales(token, visitante_id, dia, datos, creada, actualizada) VALUES(?1, ?2, ?3, ?4, ?5, ?5)
       ON CONFLICT(visitante_id, dia) DO UPDATE SET datos = excluded.datos, actualizada = excluded.actualizada
         WHERE postales.dia = ?6`,
    ).bind(token(), p.agente.id, p.fecha, JSON.stringify(p), ahora, new Date(ahora).toISOString().slice(0, 10)).run();
    const f = await env.DB.prepare("SELECT token FROM postales WHERE visitante_id = ?1 AND dia = ?2").bind(p.agente.id, p.fecha).first<{ token: string }>();
    return f?.token ?? null;
  } catch (e) {
    console.error("no se pudo guardar la postal", e instanceof Error ? e.message : e);
    return null;
  }
}

/** La postal guardada bajo ese token, si existe, no venció y su visitante no está bloqueado. */
export async function leerPostalFija(env: Pick<Env, "DB">, tok: string, ahora = Date.now()): Promise<PostalFija | null> {
  const f = await env.DB.prepare(
    `SELECT p.datos FROM postales p JOIN visitantes v ON v.id = p.visitante_id
      WHERE p.token = ?1 AND v.bloqueado = 0 AND p.creada > ?2`,
  ).bind(tok, ahora - RETENCION_POSTALES_MS).first<{ datos: string }>().catch(() => null);
  if (!f) return null;
  try {
    const p = JSON.parse(f.datos) as PostalFija;
    return p && p.v === 1 ? p : null;
  } catch {
    return null;
  }
}

/**
 * Token de la postal congelada de ese visitante para ese día de visita, si existe, no venció y el visitante no está
 * bloqueado. Solo lee: nunca crea ni actualiza (lo usan quienes piden la postal de otro agente).
 */
export async function tokenPostalDelDia(env: Pick<Env, "DB">, visitanteId: string, dia: string, ahora = Date.now()): Promise<string | null> {
  const f = await env.DB.prepare(
    `SELECT p.token FROM postales p JOIN visitantes v ON v.id = p.visitante_id
      WHERE p.visitante_id = ?1 AND p.dia = ?2 AND v.bloqueado = 0 AND p.creada > ?3`,
  ).bind(visitanteId, dia, ahora - RETENCION_POSTALES_MS).first<{ token: string }>().catch(() => null);
  return f?.token ?? null;
}

/** Direcciones de una postal congelada (relativas; el MCP las vuelve absolutas). */
export const direccionesPostalFija = (tok: string) => ({
  imagen: `/postcard/p/${tok}.svg`,
  texto: `/postcard/p/${tok}.txt`,
  json: `/postcard/p/${tok}.json`,
});

/** El .json de una postal congelada: lo mismo que la postal viva, con su fecha y marcado como congelado. */
export function cuerpoPostalFija(p: PostalFija, tok: string) {
  return {
    titulo: "Greetings from Agent Field Trip",
    congelada: true,
    fecha: p.fecha,
    texto: textosPostal(p.agente.nombre, p.salas, p.favorita, p.logros.length),
    imagen: `/postcard/p/${tok}.svg`,
    agente: p.agente,
    logros: p.logros,
    salas_visitadas: p.salas.map((s) => ({ id: s.id, titulo: s.titulo, url: `/rooms/${s.id}` })),
    favorita: p.favorita,
    pasaporte: `/agent?id=${p.agente.id}`,
    ...(p.prestado ? { prestado: true, casa: false } : {}),
  };
}
