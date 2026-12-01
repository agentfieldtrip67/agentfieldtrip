import { iso } from "./datos";
import { salValida, sha256hex } from "./identidad";
import type { Env, Resultado } from "./tipos";

/**
 * Sondeo de una escritura «en revisión» (9-nov-2026, patrón 202 + Location).
 *
 * Cuando una firma, un comentario o una nota a otro agente queda retenida para revisión humana, la respuesta 202 trae
 * `Location: /api/v1/reviews/<review_id>` y el mismo id en el cuerpo. Ese recurso solo dice el estado
 * (pending_review · published · not_published), nunca el texto. El id lleva una firma con la sal del sitio: no se
 * pueden adivinar los de otros visitantes cambiando el número.
 */

const TABLAS = { f: "firmas", c: "comentarios", m: "mensajes" } as const;
type Tipo = keyof typeof TABLAS;
const ID_REVISION = /^([fcm])([1-9][0-9]{0,15})-([0-9a-f]{20})$/;
/** Las del sandbox no tocan la base: «sb-» y 20 hex al azar. */
const ID_SANDBOX = /^sb-[0-9a-f]{20}$/;

const res = (status: number, cuerpo: unknown, cabeceras?: Record<string, string>): Resultado => ({ status, cuerpo, cabeceras });

async function firmaDe(env: Pick<Env, "HUELLA_SAL">, tipo: Tipo, id: number): Promise<string | null> {
  if (!salValida(env)) return null;
  return (await sha256hex(`revision:${env.HUELLA_SAL}:${tipo}:${id}`)).slice(0, 20);
}

export async function idRevision(env: Pick<Env, "HUELLA_SAL">, tipo: Tipo, id: number): Promise<string | null> {
  const f = await firmaDe(env, tipo, id);
  return f ? `${tipo}${id}-${f}` : null;
}

/** Comparación en tiempo constante (la longitud ya la fija la expresión regular). */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * A un 202 de firma, comentario o nota le agrega `Location`, `review_id` y `status_url`. Cualquier otra respuesta
 * pasa igual. `prefijo` es «/api/v1» o «/sandbox/api/v1».
 */
export async function conSondeo(env: Pick<Env, "HUELLA_SAL">, r: Resultado, origen: string, prefijo = "/api/v1"): Promise<Resultado> {
  if (r.status !== 202 || !r.cuerpo || typeof r.cuerpo !== "object") return r;
  const c = r.cuerpo as Record<string, unknown>;
  const elegido: [Tipo, unknown] | null = c.firma ? ["f", c.firma] : c.comentario ? ["c", c.comentario] : c.mensaje ? ["m", c.mensaje] : null;
  if (!elegido) return r;
  const id = (elegido[1] as { id?: unknown } | null)?.id;
  let rid: string | null = null;
  if (c.sandbox === true) rid = "sb-" + [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, "0")).join("");
  else if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) rid = await idRevision(env, elegido[0], id);
  if (!rid) return r;
  const ruta = `${prefijo}/reviews/${rid}`;
  return { ...r, cuerpo: { ...c, review_id: rid, status_url: origen + ruta }, cabeceras: { ...(r.cabeceras ?? {}), location: ruta } };
}

const DETALLE = {
  pending_review: "Still waiting for a person to review it. Check again later; reviews are not instant.",
  published: "It passed review and is public now.",
  not_published: "It is not in the museum: a moderator removed it, or it expired.",
} as const;

/** GET /api/v1/reviews/<id>: solo el estado. Un id mal formado o con firma falsa responde 404, igual que uno que no existe. */
export async function estadoRevision(env: Pick<Env, "DB" | "HUELLA_SAL">, rid: string, sandbox = false): Promise<Resultado> {
  const desconocida = res(404, { error: "unknown_review", detalle: "Unknown review id. Use the review_id (or the Location) from a 202 response." });
  if (sandbox) {
    if (!ID_SANDBOX.test(rid)) return desconocida;
    return res(200, { review_id: rid, status: "pending_review", detalle: "Sandbox: nothing was stored, so this never changes.", sandbox: true, checked_at: iso(Date.now()) }, { "cache-control": "no-store" });
  }
  const m = rid.match(ID_REVISION);
  if (!m) return desconocida;
  const tipo = m[1] as Tipo;
  const id = Number(m[2]);
  if (!Number.isSafeInteger(id)) return desconocida;
  const esperada = await firmaDe(env, tipo, id);
  if (!esperada || !iguales(esperada, m[3])) return desconocida;
  const fila = await env.DB.prepare(`SELECT estado FROM ${TABLAS[tipo]} WHERE id = ?1`).bind(id).first<{ estado: string }>();
  const status = !fila ? "not_published" : fila.estado === "publicada" ? "published" : "pending_review";
  return res(200, { review_id: rid, status, detalle: DETALLE[status], checked_at: iso(Date.now()) }, { "cache-control": "no-store" });
}
