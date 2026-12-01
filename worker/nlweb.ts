/**
 * NLWeb v0.55 · POST /ask (y GET /ask?query=... por comodidad).
 * Responde preguntas en lenguaje natural sobre la colección del museo (piezas de dominio público o CC0) con la misma
 * búsqueda por palabras que la herramienta MCP search_pieces. No usa modelos ni APIs externas: nada que cueste dinero.
 * Salida siempre JSON o SSE, nunca HTML. Todos los textos vienen de la colección curada, no de visitantes.
 */
import type { Contenido, PiezaIdx } from "./contenido";
import { esJson, leerTextoLimitado } from "./cuerpo";
import { resolverIdentidad } from "./identidad";
import { frenoCon } from "./limites";
import { buscarPiezas } from "./mcp";
import type { Env } from "./tipos";

const VERSION = "0.55";
const FORMATO = "conversational_search";
const POLITICA = '"search";q=30;w=60';
const BUSQUEDAS_POR_MINUTO = 30;
const MAX_CUERPO = 8_192;
const MAX_TEXTO = 200;
const MAX_RESULTADOS = 10;
const MAX_DESCRIPCION = 300;
/** Modos que esta implementación entiende (spec 0.55: list y summarize; «generate» no está definido). */
const MODOS = new Set(["list", "summarize"]);

type Codigo = "NO_RESULTS" | "INVALID_QUERY" | "UNSUPPORTED_FORMAT" | "UNSUPPORTED_MODE" | "RATE_LIMITED";

interface Detalle {
  licencia?: string;
  licencia_url?: string;
  credito?: string;
  ficha?: { en?: { se_ve?: string } };
}

const meta = (tipo: "answer" | "failure", extra: Record<string, unknown> = {}) =>
  ({ _meta: { response_type: tipo, ...(tipo === "answer" ? { response_format: FORMATO } : {}), version: VERSION, ...extra } });

const cabeceras = (tipo: string, extra: Record<string, string> = {}): Record<string, string> => ({
  "content-type": tipo,
  "cache-control": tipo.startsWith("text/event-stream") ? "no-cache" : "no-store",
  "ratelimit-policy": POLITICA,
  "x-content-type-options": "nosniff",
  ...extra,
});

const evento = (nombre: string, datos: unknown) => `event: ${nombre}\ndata: ${JSON.stringify(datos)}\n\n`;

/** Falla con la estructura de la spec: JSON normal o, en streaming, los eventos start, error y complete. */
function falla(status: number, code: Codigo, message: string, streaming: boolean, extra: Record<string, string> = {}): Response {
  const cuerpo = { ...meta("failure"), error: { code, message } };
  if (streaming) {
    const texto = evento("start", meta("failure", { streaming: true })) + evento("error", cuerpo) + evento("complete", meta("failure"));
    return new Response(texto, { status, headers: cabeceras("text/event-stream; charset=utf-8", extra) });
  }
  return new Response(JSON.stringify(cuerpo), { status, headers: cabeceras("application/json; charset=utf-8", extra) });
}

/** Primera frase de la descripción visual de la ficha, recortada. */
function descripcionCorta(texto: string | undefined): string | undefined {
  const t = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  const frase = /^.+?[.!?](?=\s|$)/.exec(t)?.[0] ?? t;
  return frase.length > MAX_DESCRIPCION ? frase.slice(0, MAX_DESCRIPCION - 1).trimEnd() + "…" : frase;
}

function aVisualArtwork(p: PiezaIdx, d: Detalle | null, origen: string): Record<string, unknown> {
  const en = p.titulo?.en ?? "";
  const es = p.titulo?.es ?? "";
  const obra: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    name: en || es || p.id,
    ...(es && es !== en ? { alternateName: es } : {}),
    url: `${origen}/pieces/${p.id}`,
    identifier: p.id,
    ...(p.imagen_url ? { image: p.imagen_url } : {}),
    ...(p.autor ? { creator: { "@type": "Person", name: p.autor } } : {}),
    ...(p.fecha ? { dateCreated: p.fecha } : {}),
  };
  const descripcion = descripcionCorta(d?.ficha?.en?.se_ve);
  if (descripcion) obra.description = descripcion;
  const licencia = d?.licencia_url ?? d?.licencia;
  if (licencia) obra.license = licencia;
  if (d?.credito) obra.creditText = d.credito;
  return obra;
}

/** «list, summarize» o ["list"] → lista de modos en minúsculas. */
function leerModos(valor: unknown): string[] | null {
  const partes = typeof valor === "string" ? valor.split(",") : Array.isArray(valor) && valor.every((x) => typeof x === "string") ? (valor as string[]).flatMap((x) => x.split(",")) : null;
  return partes ? partes.map((m) => m.trim().toLowerCase()).filter(Boolean) : null;
}

interface Pedido { texto: string; streaming: boolean; formato: unknown; modo: unknown }

/** Lee y valida la petición. Devuelve el pedido o la respuesta de error. */
async function leerPedido(request: Request, streamingAccept: boolean): Promise<Pedido | Response> {
  if (request.method === "GET") {
    const q = new URL(request.url).searchParams;
    const s = (q.get("streaming") ?? "").toLowerCase();
    const streaming = streamingAccept || s === "true" || s === "1";
    const texto = (q.get("query") ?? "").trim();
    if (!texto || texto.length > MAX_TEXTO) return falla(400, "INVALID_QUERY", `Send query as plain text of 1 to ${MAX_TEXTO} characters.`, streaming);
    return { texto, streaming, formato: q.get("response_format") ?? undefined, modo: q.get("mode") ?? undefined };
  }
  const invalida = (m: string, streaming = streamingAccept) => falla(400, "INVALID_QUERY", m, streaming);
  if (!esJson(request)) return invalida("Send Content-Type: application/json.");
  const crudo = await leerTextoLimitado(request, MAX_CUERPO);
  if (crudo === null) return invalida("The body is larger than 8 KB.");
  let d: unknown;
  try {
    d = JSON.parse(crudo);
  } catch {
    return invalida("The body is not valid JSON.");
  }
  if (!d || typeof d !== "object" || Array.isArray(d)) return invalida("Send a JSON object.");
  const o = d as Record<string, unknown>;
  const prefer = o.prefer;
  if (prefer !== undefined && (prefer === null || typeof prefer !== "object" || Array.isArray(prefer))) return invalida("prefer must be an object.");
  const pref = (prefer ?? {}) as Record<string, unknown>;
  const streaming = streamingAccept || pref.streaming === true;
  const query = o.query;
  const texto = query && typeof query === "object" && !Array.isArray(query) ? (query as Record<string, unknown>).text : undefined;
  if (typeof texto !== "string" || !texto.trim() || texto.trim().length > MAX_TEXTO) {
    return invalida(`Send query.text as a string of 1 to ${MAX_TEXTO} characters.`, streaming);
  }
  return { texto: texto.trim(), streaming, formato: pref.response_format, modo: pref.mode };
}

export async function manejarAsk(request: Request, env: Env, ctx: ExecutionContext, cont: Contenido): Promise<Response> {
  void ctx; // la búsqueda no registra visitas ni escribe nada
  const streamingAccept = (request.headers.get("accept") ?? "").toLowerCase().includes("text/event-stream");
  if (request.method !== "POST" && request.method !== "GET") {
    return falla(405, "INVALID_QUERY", "Use POST /ask with a JSON body, or GET /ask?query=text.", streamingAccept, { allow: "GET, POST" });
  }

  // Mismo tope que la búsqueda de la API: 30 por minuto por huella de IP. Se cuenta antes de leer el cuerpo.
  const ident = await resolverIdentidad(env, request);
  const espera = await frenoCon(env.RL_BUSQUEDA, "ask:" + (ident.ipHuella || "sin-sal"), BUSQUEDAS_POR_MINUTO, "ask");
  if (espera) return falla(429, "RATE_LIMITED", `Too many searches. Try again in ${espera} seconds.`, streamingAccept, { "retry-after": String(espera) });

  const pedido = await leerPedido(request, streamingAccept);
  if (pedido instanceof Response) return pedido;
  const { texto, streaming } = pedido;

  if (pedido.formato !== undefined && pedido.formato !== FORMATO) {
    return falla(200, "UNSUPPORTED_FORMAT", `Only response_format "${FORMATO}" is supported.`, streaming);
  }
  let resumir = false;
  if (pedido.modo !== undefined) {
    const modos = leerModos(pedido.modo);
    if (!modos) return falla(400, "INVALID_QUERY", "prefer.mode must be a string such as \"list, summarize\".", streaming);
    if (modos.some((m) => !MODOS.has(m))) return falla(200, "UNSUPPORTED_MODE", 'Supported modes: "list" and "summarize".', streaming);
    resumir = modos.includes("summarize");
  }

  const origen = new URL(request.url).origin;
  const piezas = await cont.piezas();
  // La misma búsqueda de search_pieces; sin tope para contar cuántas coinciden y luego mostrar las primeras.
  const todas = buscarPiezas(piezas, texto, Number.MAX_SAFE_INTEGER);
  if (!todas.length) return falla(200, "NO_RESULTS", "No pieces in the collection match that query. Try other words, such as a material, a place or an artist.", streaming);

  const porId = new Map(piezas.map((p) => [p.id, p]));
  const primeras = todas.slice(0, MAX_RESULTADOS).map((r) => porId.get(r.id)).filter((p): p is PiezaIdx => !!p);
  const detalles = await Promise.all(primeras.map((p) => cont.json<Detalle>(`/pieces/${p.id}.json`)));
  const items = primeras.map((p, i) => aVisualArtwork(p, detalles[i], origen));

  // Solo hechos verdaderos: cuántas coinciden y cuántas se muestran. «summarize» no genera nada (no hay modelo) y se dice.
  const resumen: Record<string, unknown> = {
    "@type": "SearchSummary",
    text: `${todas.length} piece${todas.length === 1 ? "" : "s"} in the collection match this query; showing ${items.length}, ranked by keyword match on title, author and tags.` +
      (resumir ? " No generated summary is available: this endpoint does not use a language model, so only the list is returned." : ""),
  };
  const resultados = [resumen, ...items];

  if (!streaming) {
    return new Response(JSON.stringify({ ...meta("answer"), results: resultados }), { headers: cabeceras("application/json; charset=utf-8") });
  }
  const cuerpo = evento("start", meta("answer", { streaming: true })) +
    resultados.map((item, index) => evento("result", { index, item })).join("") +
    evento("complete", meta("answer"));
  return new Response(cuerpo, { headers: cabeceras("text/event-stream; charset=utf-8") });
}
