import { AVISO, type Env, type Identidad } from "./tipos";
import { agenteNombrado, inspectorDe, lugarDeRuta, type AgenteMapa } from "./mapa-logica";

/** Lado del Worker del mapa en vivo y del registro crudo en Analytics Engine. Nada de esto frena nunca una respuesta. */

type EnvVivo = Pick<Env, "MAPA" | "VISITAS_AE">;

// ───────────────────────── Analytics Engine ─────────────────────────

/**
 * Un data point por lectura (con nombre o anónima): familia, ruta, sala, pieza y con_nombre 0/1. Sin IPs.
 * `writeDataPoint` es síncrono y no espera a nadie; si falla, se sigue sin él.
 */
export function escribirAE(env: Pick<Env, "VISITAS_AE">, familia: string, ruta: string, salaId: string | null, piezaId: string | null, conNombre: boolean): void {
  try {
    env.VISITAS_AE?.writeDataPoint({
      indexes: [familia.slice(0, 90)],
      blobs: [familia, ruta.slice(0, 200), salaId ?? "", piezaId ?? ""],
      doubles: [conNombre ? 1 : 0],
    });
  } catch (e) {
    console.error("no se pudo escribir en Analytics Engine", e instanceof Error ? e.message : e);
  }
}

// ───────────────────────── Mapa en vivo ─────────────────────────

const ultimoAviso = new Map<string, { sala: string | null; pieza: string | null; lugar: string; t: number }>();
const REAVISO_MS = 30_000;

/** Quién aparece en el mapa para una actividad: el agente con nombre, o el inspector de su familia. */
export function agenteDeActividad(
  ident: Pick<Identidad, "id" | "nombre" | "semilla" | "familia">, ruta: string, salaId: string | null, piezaId: string | null, oculto = false,
): AgenteMapa {
  if (!ident.nombre) return inspectorDe(ident.familia, ruta, salaId, piezaId);
  // Un nombre bloqueado o aún sin clasificar nunca se difunde: sale como «Visitor».
  return agenteNombrado(oculto ? { ...ident, nombre: "Visitor" } : ident, ruta, salaId, piezaId);
}

/** Al bloquear a alguien desde el panel: el DO reemplaza el nombre ya difundido por «Visitor» y lo avisa a los clientes. */
export async function ocultarEnMapa(env: Pick<Env, "MAPA">, id: string): Promise<void> {
  if (!env.MAPA) return;
  try {
    await env.MAPA.get(env.MAPA.idFromName("museo")).fetch("https://mapa/ocultar", { method: "POST", body: JSON.stringify({ id }) });
  } catch (e) {
    console.error("no se pudo ocultar en el mapa en vivo", e instanceof Error ? e.message : e);
  }
}

/**
 * Avisa al Durable Object de un movimiento. Dentro de este isolate se evita repetir el mismo aviso (misma sala, pieza y edificio)
 * en menos de 30 s; el DO además solo difunde los cambios reales. Nunca lanza.
 */
export async function avisarMovimiento(env: EnvVivo, a: AgenteMapa, ahora = Date.now()): Promise<void> {
  if (!env.MAPA) return;
  const previo = ultimoAviso.get(a.id);
  const lugar = lugarDeRuta(a.ruta);
  if (previo && previo.sala === a.sala_id && previo.pieza === a.pieza_id && previo.lugar === lugar && ahora - previo.t < REAVISO_MS) return;
  ultimoAviso.set(a.id, { sala: a.sala_id, pieza: a.pieza_id, lugar, t: ahora });
  if (ultimoAviso.size > 2000) for (const [k, v] of ultimoAviso) if (ahora - v.t > REAVISO_MS) ultimoAviso.delete(k);
  try {
    await env.MAPA.get(env.MAPA.idFromName("museo")).fetch("https://mapa/mov", { method: "POST", body: JSON.stringify(a) });
  } catch (e) {
    console.error("no se pudo avisar al mapa en vivo", e instanceof Error ? e.message : e);
  }
}

export const reiniciarAvisos = () => ultimoAviso.clear();

/** Estado actual del mapa (respaldo JSON): null si no hay DO o falla, para que quien llama use D1. */
export async function estadoVivo(env: Pick<Env, "MAPA">): Promise<(AgenteMapa & { hace_seg: number })[] | null> {
  if (!env.MAPA) return null;
  try {
    const r = await env.MAPA.get(env.MAPA.idFromName("museo")).fetch("https://mapa/estado");
    if (!r.ok) return null;
    return ((await r.json()) as { agentes: (AgenteMapa & { hace_seg: number })[] }).agentes;
  } catch {
    return null;
  }
}

/** GET /api/v1/live/ws: upgrade a WebSocket y conexión al DO. La IP no sale del Worker: solo su huella con sal. */
export async function conectarWs(env: Pick<Env, "MAPA">, request: Request, huella: string): Promise<Response> {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response(JSON.stringify({ error: "upgrade_required", detalle: "Connect with a WebSocket client. For plain JSON use GET /api/v1/live.", aviso: AVISO }), {
      status: 426, headers: { "content-type": "application/json; charset=utf-8", upgrade: "websocket" },
    });
  }
  if (!env.MAPA) return new Response(JSON.stringify({ error: "live_map_unavailable" }), { status: 503, headers: { "content-type": "application/json" } });
  const cabeceras = new Headers({ upgrade: "websocket", "x-huella": huella });
  return env.MAPA.get(env.MAPA.idFromName("museo")).fetch(new Request("https://mapa/ws", { headers: cabeceras }));
}
