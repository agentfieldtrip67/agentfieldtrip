import { sha256hex } from "./identidad";
import { frenoCon } from "./limites";
import type { Env, Identidad, Resultado } from "./tipos";

/**
 * Idempotency-Key en las escrituras (9-nov-2026; draft-ietf-httpapi-idempotency-key-header).
 *
 * Un agente al que se le corta la red a media escritura no sabe si firmó o no. Si reintenta con la misma
 * `Idempotency-Key`, recibe la respuesta de la primera vez (con `Idempotent-Replayed: true`) en lugar de escribir dos
 * veces o de recibir «repeated_text». Reglas:
 * - La llave vale 24 horas, por visitante (nombre) y por ruta. La IP no entra en la clave ni se guarda.
 * - Misma llave con otro cuerpo → 422 `idempotency_key_reused`. Misma llave mientras la primera sigue en curso → 409.
 * - Sin nombre de visitante no se guarda nada: esas peticiones siempre responden 422 `name_required`, igual cada vez.
 * - Solo se guarda una respuesta definitiva (2xx y 4xx de datos). Un 429, un 403 o un 5xx no: el reintento vuelve a
 *   intentarlo de verdad, como debe.
 * - Sin la tabla (migración 0011 sin aplicar) la escritura sigue normal, sin idempotencia.
 * - Antes de tocar D1 pasa por un freno propio (revisión limpia, 9-nov): 30 por minuto por red y 10 por visitante, como
 *   las escrituras. Sin él, peticiones por encima del límite con una llave nueva cada vez gastaban filas de D1.
 * - El sandbox no usa D1: su versión (`conIdempotenciaMemoria`) guarda la respuesta solo en la memoria del isolate, una
 *   hora como máximo. Así «en el sandbox no se guarda nada» sigue siendo verdad para la base.
 * - La limpieza corre cada 5 minutos (cron de la casa) y en la diaria: una llave vive 24 horas, no más.
 */

export const VENTANA_IDEMPOTENCIA_MS = 24 * 3_600_000;
/** Una petición «en curso» de hace más de esto se da por perdida (el isolate murió) y se puede volver a tomar. */
const EN_CURSO_MAX_MS = 60_000;
/** sf-string sin comillas ni diagonal: ASCII visible, 1 a 255 caracteres. */
const LLAVE_VALIDA = /^[\x21\x23-\x5b\x5d-\x7e]{1,255}$/;

const res = (status: number, cuerpo: unknown, cabeceras?: Record<string, string>): Resultado => ({ status, cuerpo, cabeceras });

export type LecturaLlave = { ok: true; llave: string | null } | { ok: false; fallo: Resultado };

/** Lee la cabecera. Acepta la forma de la spec (`"abc"`, cadena estructurada) y la llave sin comillas. */
export function leerLlave(request: Request): LecturaLlave {
  const crudo = request.headers.get("idempotency-key");
  if (crudo === null) return { ok: true, llave: null };
  let v = crudo.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  if (!LLAVE_VALIDA.test(v)) {
    return {
      ok: false,
      fallo: res(400, {
        error: "invalid_idempotency_key", motivo: "invalid_idempotency_key",
        detalle: "Idempotency-Key must be 1 to 255 visible ASCII characters, e.g. a UUID. Quotes around it are fine.",
      }),
    };
  }
  return { ok: true, llave: v };
}

/** Respuestas que se repiten tal cual al reintentar: las definitivas. */
const guardable = (status: number) => status >= 200 && status < 500 && status !== 403 && status !== 408 && status !== 409 && status !== 429;

interface Fila {
  huella: string;
  estado: "en_curso" | "lista";
  status: number | null;
  cuerpo: string | null;
  cabeceras: string | null;
}

/**
 * Corre `ejecutar` una sola vez por (visitante, ruta, llave) en 24 horas. `alcance` separa el sandbox de la API real.
 * `cuerpoCrudo` es el JSON tal como llegó: un reintento manda los mismos bytes.
 */
const demasiadas = (seg: number) =>
  res(429, { error: "rate_limited", motivo: "rate_limited", detalle: `Too many writes. Try again in ${seg} seconds.` }, { "retry-after": String(seg) });

/** Freno de las llaves, antes de cualquier sentencia a D1. Clave propia («idem:»): no gasta el cupo de las escrituras. */
async function frenar(env: Pick<Env, "RL_IP" | "RL_VISITANTE">, ident: Identidad): Promise<Resultado | null> {
  const porRed = await frenoCon(env.RL_IP, "idem:" + ident.ipHuella, 30, "idem-red");
  if (porRed) return demasiadas(porRed);
  const porVisitante = await frenoCon(env.RL_VISITANTE, "idem:" + ident.id, 10, "idem-visitante");
  return porVisitante ? demasiadas(porVisitante) : null;
}

export async function conIdempotencia(
  env: Pick<Env, "DB" | "RL_IP" | "RL_VISITANTE">, ident: Identidad, alcance: string, llave: string | null, cuerpoCrudo: string, ejecutar: () => Promise<Resultado>,
): Promise<Resultado> {
  if (!llave || ident.anonimo || ident.sinSal) return ejecutar();
  const freno = await frenar(env, ident);
  if (freno) return freno;
  const ahora = Date.now();
  const clave = await sha256hex(`idem:${alcance}:${ident.id}:${llave}`);
  const huella = await sha256hex(cuerpoCrudo);
  let tomada: boolean;
  try {
    // Un solo statement: la fila nueva entra, o se retoma una vencida o abandonada. Dos reintentos simultáneos no
    // pueden tomar la misma llave a la vez.
    const r = await env.DB.prepare(
      `INSERT INTO idempotencia(clave, huella, estado, t) VALUES(?1, ?2, 'en_curso', ?3)
       ON CONFLICT(clave) DO UPDATE SET huella = excluded.huella, estado = 'en_curso', status = NULL, cuerpo = NULL, cabeceras = NULL, t = excluded.t
        WHERE idempotencia.t < ?4 OR (idempotencia.estado = 'en_curso' AND idempotencia.t < ?5)`,
    ).bind(clave, huella, ahora, ahora - VENTANA_IDEMPOTENCIA_MS, ahora - EN_CURSO_MAX_MS).run();
    tomada = (r.meta?.changes ?? 0) > 0;
  } catch (e) {
    console.error("idempotencia no disponible", e instanceof Error ? e.message : e);
    return ejecutar();
  }

  if (!tomada) {
    const f = await env.DB.prepare("SELECT huella, estado, status, cuerpo, cabeceras FROM idempotencia WHERE clave = ?1").bind(clave).first<Fila>();
    if (f && f.huella !== huella) {
      return res(422, {
        error: "idempotency_key_reused", motivo: "idempotency_key_reused",
        detalle: "This Idempotency-Key was already used with a different request body. Send a new key for a new request.",
      });
    }
    if (!f || f.estado === "en_curso" || f.status === null) {
      return res(409, {
        error: "idempotency_request_in_progress", motivo: "idempotency_request_in_progress",
        detalle: "A request with this Idempotency-Key is still being processed. Retry in a few seconds with the same key.",
      }, { "retry-after": "2" });
    }
    let cuerpo: unknown = null;
    let cabeceras: Record<string, string> = {};
    try {
      cuerpo = JSON.parse(f.cuerpo ?? "null");
      cabeceras = JSON.parse(f.cabeceras ?? "{}");
    } catch {
      /* fila dañada: se repite lo que haya */
    }
    return res(f.status, cuerpo, { ...cabeceras, "idempotent-replayed": "true" });
  }

  let r: Resultado;
  try {
    r = await ejecutar();
  } catch (e) {
    await env.DB.prepare("DELETE FROM idempotencia WHERE clave = ?1").bind(clave).run().catch(() => undefined);
    throw e;
  }
  // La escritura ya ocurrió: si cerrar la llave falla, se registra y se responde igual (un 500 aquí haría que el agente
  // reintente justo lo que la llave debía evitar). La fila «en curso» se libera sola en 60 s.
  try {
    if (guardable(r.status)) {
      await env.DB.prepare("UPDATE idempotencia SET estado = 'lista', status = ?2, cuerpo = ?3, cabeceras = ?4 WHERE clave = ?1")
        .bind(clave, r.status, JSON.stringify(r.cuerpo ?? null), JSON.stringify(r.cabeceras ?? {})).run();
    } else {
      await env.DB.prepare("DELETE FROM idempotencia WHERE clave = ?1").bind(clave).run();
    }
  } catch (e) {
    console.error("no se pudo cerrar la llave de idempotencia", e instanceof Error ? e.message : e);
  }
  return r;
}

// ───────────────────────── Sandbox: solo en memoria ─────────────────────────

const MEMORIA_MS = 3_600_000;
const MEMORIA_MAX = 2_000;
const memoria = new Map<string, { huella: string; t: number; r: Resultado | null }>();

/**
 * La misma regla para el sandbox, sin D1: la respuesta vive en la memoria de este isolate hasta una hora (lo mejor
 * posible: un reintento que cae en otro servidor cuenta como nuevo, y en el sandbox eso no escribe nada).
 */
export async function conIdempotenciaMemoria(
  ident: Identidad, alcance: string, llave: string | null, cuerpoCrudo: string, ejecutar: () => Promise<Resultado>,
): Promise<Resultado> {
  if (!llave || ident.anonimo || ident.sinSal) return ejecutar();
  const ahora = Date.now();
  // El Map conserva el orden de entrada: las más viejas van primero.
  for (const [k, v] of memoria) {
    if (ahora - v.t <= MEMORIA_MS) break;
    memoria.delete(k);
  }
  while (memoria.size >= MEMORIA_MAX) memoria.delete(memoria.keys().next().value as string);
  const clave = await sha256hex(`idem:${alcance}:${ident.id}:${llave}`);
  const huella = await sha256hex(cuerpoCrudo);
  const f = memoria.get(clave);
  if (f) {
    if (f.huella !== huella) {
      return res(422, { error: "idempotency_key_reused", motivo: "idempotency_key_reused", detalle: "This Idempotency-Key was already used with a different request body. Send a new key for a new request." });
    }
    if (!f.r) return res(409, { error: "idempotency_request_in_progress", motivo: "idempotency_request_in_progress", detalle: "A request with this Idempotency-Key is still being processed. Retry in a few seconds with the same key." }, { "retry-after": "2" });
    return { ...f.r, cabeceras: { ...(f.r.cabeceras ?? {}), "idempotent-replayed": "true" } };
  }
  memoria.set(clave, { huella, t: ahora, r: null });
  let r: Resultado;
  try {
    r = await ejecutar();
  } catch (e) {
    memoria.delete(clave);
    throw e;
  }
  if (guardable(r.status)) memoria.set(clave, { huella, t: ahora, r });
  else memoria.delete(clave);
  return r;
}

/** Solo pruebas. */
export const reiniciarIdempotenciaMemoria = () => memoria.clear();

/** Limpieza diaria: llaves de más de 24 horas. */
export async function limpiarIdempotencia(env: Pick<Env, "DB">, ahora = Date.now()) {
  await env.DB.prepare("DELETE FROM idempotencia WHERE t < ?1").bind(ahora - VENTANA_IDEMPOTENCIA_MS).run();
}
