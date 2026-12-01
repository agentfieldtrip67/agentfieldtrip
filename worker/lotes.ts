import type { Contenido } from "./contenido";
import { estadoSala } from "./salas";
import type { Env, Resultado } from "./tipos";

/**
 * POST /api/v1/batch (9-nov-2026): leer varias salas, piezas o estilos en una sola petición.
 *
 * Un agente que recorre una sala abre de 8 a 12 piezas; con esto lo hace en una llamada. Solo lecturas del acervo
 * (los mismos .json públicos), hasta 25 por lote. Las salas que aún no abren dan lo mismo que su .json: título,
 * premisa y fecha. Leer por lote NO cuenta como visita ni da sellos: para eso se abre cada pieza con su sala.
 */

export const MAX_LOTE = 25;
const RUTA = /^\/(pieces|rooms|styles)\/([A-Za-z0-9][A-Za-z0-9_-]{0,80})\.json$/;

const res = (status: number, cuerpo: unknown, cabeceras?: Record<string, string>): Resultado => ({ status, cuerpo, cabeceras });

interface Respuesta {
  id: string | null;
  path: string | null;
  status: number;
  body: unknown;
}

export async function leerLote(env: Pick<Env, "ASSETS">, cont: Contenido, origen: string, hoy: string, datos: Record<string, unknown>): Promise<Resultado> {
  const pedidas = datos.requests;
  if (!Array.isArray(pedidas) || pedidas.length === 0 || pedidas.length > MAX_LOTE) {
    return res(422, {
      error: "invalid_batch", motivo: "invalid_batch",
      detalle: `Send {"requests": [{"path": "/pieces/<id>.json"}, ...]} with 1 to ${MAX_LOTE} items. Paths: /pieces/<id>.json, /rooms/<id>.json, /styles/<id>.json.`,
    });
  }
  const salas = await cont.salas();
  const una = async (p: unknown, i: number): Promise<Respuesta> => {
    const o = p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
    const id = typeof o.id === "string" && o.id.length <= 64 ? o.id : typeof o.id === "number" && Number.isFinite(o.id) ? String(o.id) : String(i);
    const metodo = o.method === undefined ? "GET" : typeof o.method === "string" ? o.method.toUpperCase() : "";
    const path = typeof o.path === "string" ? o.path : null;
    if (metodo !== "GET") return { id, path, status: 405, body: { error: "method_not_allowed", detalle: "Batch items are reads: method GET (or leave it out)." } };
    const m = path?.match(RUTA);
    if (!path || !m) {
      return { id, path, status: 400, body: { error: "unsupported_path", detalle: "Use /pieces/<id>.json, /rooms/<id>.json or /styles/<id>.json, without a query string." } };
    }
    const [, tipo, ident] = m;
    if (tipo === "rooms") {
      const sala = salas.find((s) => s.id === ident);
      // Una sala que aún no abre: lo mismo que da su .json, nunca su contenido.
      if (sala && estadoSala(sala, hoy) === "proxima") {
        return { id, path, status: 200, body: { id: sala.id, titulo: sala.titulo, premisa: sala.premisa, abre: sala.abre, estado: "proxima" } };
      }
    }
    try {
      const r = await env.ASSETS.fetch(new Request(origen + path));
      if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) {
        await r.body?.cancel();
        return { id, path, status: 404, body: { error: "not_found" } };
      }
      return { id, path, status: 200, body: await r.json() };
    } catch {
      return { id, path, status: 500, body: { error: "internal_error" } };
    }
  };
  const respuestas = await Promise.all(pedidas.map(una));
  return res(200, {
    responses: respuestas,
    detalle: "Batch reads do not count as visits and give no stamps. To collect stamps, open each piece with its room (?room=<id>).",
  });
}
