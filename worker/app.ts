import {
  accionAdmin, bloquearVisitante, comentar, contestar, esIdPieza, firmar, iniciarRecorrido, listaRecorridos, llaveValida, pendientes, postalJson,
} from "./acciones";
import { Contenido } from "./contenido";
import { leerTextoLimitado, esJson } from "./cuerpo";
import { leerReplay } from "./replay";
import { guardarLogrosDeVez, leerAgente, leerAhora, leerComentarios, leerDatosPostal, leerEnVivo, leerLibro, leerNotasDeVisitantes } from "./datos";
import { construirFeed } from "./feed";
import { esAgente, prefijoIp, registrarActividad, resolverIdentidad, sha256hex } from "./identidad";
import { construirLlms } from "./llms";
import { enviarMensaje, ID_AGENTE, leerEncuentros, leerMensajes, queHayDeNuevo, quienEsta, RETENCION_CASA_MS, RETENCION_MENSAJES_MS } from "./encuentros";
import { rondaDeLaCasa } from "./residentes";
import { pruebaRegistroMcp } from "./registro-mcp";
import { PREFIJO_RETO_MUSE, retoMuse } from "./muse-reto";
import { manejarMcp, serverCard } from "./mcp";
import { construirPostalSVG, construirPostalTXT } from "./postal";
import { cuerpoPostalFija, leerPostalFija, RUTA_POSTAL_FIJA, RETENCION_POSTALES_MS } from "./postales";
import { abiertasEn, estadoSala, hoyUTC, proximasTres } from "./salas";
import { conectarWs, estadoVivo } from "./en-vivo";
import { estadisticas } from "./stats";
import { anotarPulso, panelPulso } from "./pulso-envio";
import { esperaSinContar, frenoCon, limiteIp } from "./limites";
import { piezaParaMirar, piezaParaMirarMd, type PiezaPublica } from "./mirar";
import { esCategoria, leerRepos, leerTech, refrescarTech } from "./tech";
import { avatarSVG } from "../src/lib/avatar";
import { apiTaller } from "./taller-api";
import { PAGINAS_ROTATIVAS, rotarHtml, sinCondicionales } from "./rotacion";
import { salaDeLaVisita, salaDelReferer, salaPedida } from "./sala-visita";
import { redireccionIdViejo } from "./ids-viejos";
import { urlCanonica } from "./canonico";
import { filtrarSitemap } from "./sitemap";
import { anotarDescubrimiento, manejarDescubrimiento, noEncontradoMarkdown, prefiereMarkdown, rutaGemeloMarkdown } from "./descubrimiento";
import { AVISO, type Env, type Resultado } from "./tipos";
import { detenerPrestado, limpiarPrestados, manejarPrestado } from "./prestado";
import { conIdempotencia, conIdempotenciaMemoria, leerLlave, limpiarIdempotencia } from "./idempotencia";
import { conSondeo, estadoRevision } from "./revision-estado";
import { leerLote } from "./lotes";
import { escrituraSandbox, fueraDelSandbox } from "./sandbox";
import { manejarAsk } from "./nlweb";
import { SERVIDOR_DOCS, serverCardDocs } from "./docs-mcp";
import { correrCanario, estadoCanario, MINUTOS_CANARIO } from "./canario";

const MAX_CUERPO = 8_192;
/** Cron de la Tech desk; cualquier otro cron es la limpieza diaria. */
export const CRON_TECH = "0 */6 * * *";
/** Cada 5 minutos: ronda de los residentes de la casa (worker/residentes.ts). */
export const CRON_CASA = "*/5 * * * *";

const SEGURIDAD = { "x-content-type-options": "nosniff" };

function json(cuerpo: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...SEGURIDAD, ...extra },
  });
}
const deResultado = (r: Resultado, extra: Record<string, string> = {}) => json(r.cuerpo, r.status, { ...(r.status === 200 ? extra : {}), ...r.cabeceras });
const noEncontrado = () => json({ error: "not_found" }, 404);

/**
 * Respuestas que cuestan varias consultas a D1 (postal, pasaporte, primera página del libro, mapa en vivo) se guardan
 * unos segundos en la caché del centro de datos (Cache API), con la ruta como clave y sin la query: variar
 * `?x=1` ya no obliga a recalcular. El tiempo lo da el `cache-control` de la propia respuesta. Sin Cache API (pruebas),
 * se calcula siempre.
 */
/** Postal de un visitante: 60 s de caché (un bloqueo del admin se ve a lo más un minuto tarde en otros centros). */
const CACHE_VISITANTE_S = 60;
/** Postal congelada: un día. */
const CACHE_POSTAL_FIJA_S = 86_400;

/** Borra de la caché de este centro de datos lo guardado de un visitante (al bloquearlo o desbloquearlo). */
export async function purgarVisitante(origen: string, id: string, version = ""): Promise<void> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  if (!cache) return;
  await Promise.all(
    [`/postcard/${id}.svg`, `/postcard/${id}.txt`, `/api/v1/agents/${id}`, `/api/v1/agents/${id}/postcard`, `/api/v1/agents/${id}/messages`, ...rutasCacheMcp(id), "/api/v1/guestbook", "/api/v1/live", "/api/v1/encounters?n=20", llaveReplay("/api/v1", version),
      // Las mismas lecturas en el sandbox (revisión limpia, 9-nov).
      `/sandbox/api/v1/agents/${id}`, `/sandbox/api/v1/agents/${id}/postcard`, `/sandbox/api/v1/agents/${id}/messages`, "/sandbox/api/v1/guestbook", "/sandbox/api/v1/live", "/sandbox/api/v1/encounters?n=20", llaveReplay("/sandbox/api/v1", version)]
      .map((p) => cache.delete(new Request(origen + p)).catch(() => false)),
  );
}

export { conCache } from "./cache";
import { conCache, conMaxAge, llaveReplay, rutasCacheMcp, versionDeDeploy } from "./cache";

/**
 * CORS: abierto solo para leer (GET/HEAD). Las escrituras y el panel de administración no responden CORS,
 * así otra página no puede usar el navegador de un visitante para escribir en el museo.
 */
export function aplicarCors(request: Request, resp: Response): Response {
  if (resp.status === 101) return resp; // un upgrade a WebSocket no se puede copiar sin perder su socket
  if (request.method === "OPTIONS") return resp; // el preflight ya decidió qué permitir
  const ruta = new URL(request.url).pathname;
  const lectura = request.method === "GET" || request.method === "HEAD";
  const h = new Headers(resp.headers);
  for (const k of [...h.keys()]) if (k.startsWith("access-control-")) h.delete(k);
  if (lectura && !ruta.startsWith("/api/v1/admin")) h.set("access-control-allow-origin", "*");
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
}

function preflight(request: Request): Response {
  // Solo se contesta a favor de GET (p. ej. con la cabecera X-Agent-Name). POST nunca obtiene permiso.
  if (request.headers.get("access-control-request-method")?.toUpperCase() === "GET") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, HEAD",
        "access-control-allow-headers": "x-agent-name, content-type",
        "access-control-max-age": "86400",
      },
    });
  }
  return new Response(null, { status: 204, headers: { allow: "GET, HEAD, POST, OPTIONS" } });
}

/** Cuerpo JSON de una escritura: tipo application/json, leído como stream con tope de bytes. `crudo` = los bytes tal cual (huella de Idempotency-Key). */
async function leerCuerpo(request: Request): Promise<{ ok: true; datos: Record<string, unknown>; crudo: string } | { ok: false; resp: Response }> {
  if (!esJson(request)) return { ok: false, resp: json({ error: "unsupported_media_type", detalle: "Send Content-Type: application/json." }, 415) };
  const crudo = await leerTextoLimitado(request, MAX_CUERPO);
  if (crudo === null) return { ok: false, resp: json({ error: "payload_too_large" }, 413) };
  try {
    const d = JSON.parse(crudo || "{}");
    if (d && typeof d === "object" && !Array.isArray(d)) return { ok: true, datos: d as Record<string, unknown>, crudo };
  } catch {
    /* cae abajo */
  }
  return { ok: false, resp: json({ error: "invalid_json", detalle: "Send a JSON object body." }, 400) };
}

async function manejar(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const ruta = url.pathname;
  const metodo = request.method;
  const cont = new Contenido(env);
  const hoy = hoyUTC();

  if (metodo === "OPTIONS") return preflight(request);

  // ───── www → dominio sin www (worker/canonico.ts) y direcciones viejas en español (salas, estilos, carteles,
  // edificios, ?room=) → la nueva en inglés. Las dos en un solo 301: www con id viejo no da dos saltos.
  if (metodo === "GET" || metodo === "HEAD") {
    const canonica = urlCanonica(url);
    const nueva = redireccionIdViejo(canonica ?? url) ?? canonica?.href;
    if (nueva) return new Response(null, { status: 301, headers: { location: nueva, "cache-control": "public, max-age=86400", ...SEGURIDAD } });
  }

  // ───── Descubrimiento para agentes (api-catalog, ai-catalog, A2A, skills, auth.md) y la portada en Markdown
  const descubrimiento = await manejarDescubrimiento(request, env, ctx, cont, hoy);
  if (descubrimiento) return descubrimiento;

  // ───── /llms.txt
  if (ruta === "/llms.txt" && (metodo === "GET" || metodo === "HEAD")) {
    const salas = await cont.salas();
    const texto = construirLlms({ origen: url.origin, hoy, abiertas: abiertasEn(salas, hoy), proximas: proximasTres(salas, hoy) });
    return new Response(metodo === "HEAD" ? null : texto, {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", ...SEGURIDAD },
    });
  }

  // ───── /sitemap.xml: el exportado por Next sin las salas que hoy no abren (worker/sitemap.ts). Se guarda una hora en
  // la caché del centro de datos; la llave lleva el día (al cambiar entra la sala nueva) y la versión del deploy.
  if (ruta === "/sitemap.xml" && (metodo === "GET" || metodo === "HEAD")) {
    const version = (env as unknown as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id ?? "";
    const etag = `"${version}-${hoy}"`; // cambia con el deploy y con el día, que es cuando cambia el contenido
    // GET sin cabeceras condicionales, también para HEAD: así HEAD usa la misma caché y un 304 del CDN no deja el
    // sitemap vacío.
    const r = await conCache(new Request(request.url), ctx, async () => {
      const base = await env.ASSETS.fetch(new Request(request.url));
      if (!base.ok) return base;
      const salas = await cont.salas();
      const proximas = new Set(salas.filter((s) => estadoSala(s, hoy) === "proxima").map((s) => s.id));
      // Sin la lista de salas (falló la lectura) sale el sitemap completo, pero sin caché ni ETag: así no se queda así.
      return new Response(filtrarSitemap(await base.text(), proximas), {
        headers: {
          "content-type": "application/xml; charset=utf-8",
          ...(salas.length ? { "cache-control": "public, max-age=3600", etag } : { "cache-control": "no-store" }),
          ...SEGURIDAD,
        },
      });
    }, `/sitemap.xml?v=${version}&d=${hoy}`);
    if (r.status === 200 && r.headers.get("etag") === etag && request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: { etag, "cache-control": r.headers.get("cache-control") ?? "" } });
    }
    return metodo === "HEAD" ? new Response(null, { status: r.status, headers: r.headers }) : r;
  }

  // ───── /feed.xml
  if (ruta === "/feed.xml" && (metodo === "GET" || metodo === "HEAD")) {
    return new Response(metodo === "HEAD" ? null : construirFeed(await cont.salas(), hoy), {
      headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=3600", ...SEGURIDAD },
    });
  }

  // ───── /avatar/<semilla>.svg
  const av = ruta.match(/^\/avatar\/([a-z0-9-]{1,64})\.svg$/);
  if (av && metodo === "GET") {
    return new Response(avatarSVG(av[1]), {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
        ...SEGURIDAD,
      },
    });
  }
  if (ruta.startsWith("/avatar/")) return noEncontrado();

  // ───── imágenes de Next sin extensión (imagen para compartir e ícono de Apple): Cloudflare no sabría su tipo.
  if (IMAGENES_SIN_EXTENSION.has(ruta) && (metodo === "GET" || metodo === "HEAD")) {
    const r = await env.ASSETS.fetch(request);
    if (!r.ok) return r;
    const h = new Headers(r.headers);
    h.set("content-type", "image/png");
    h.set("cache-control", "public, max-age=86400");
    h.set("x-content-type-options", "nosniff");
    return new Response(metodo === "HEAD" ? null : r.body, { status: r.status, headers: h });
  }

  // ───── /postcard/p/<token>.svg|.txt|.json: postal congelada (worker/postales.ts). Caché de un día: el contenido no
  // cambia (salvo una actualización el mismo día de visita) y así un bloqueo del admin se ve pronto.
  const pf = ruta.match(RUTA_POSTAL_FIJA);
  if (pf && metodo === "GET") return conCache(request, ctx, async () => {
    const p = await leerPostalFija(env, pf[1]);
    if (!p) return new Response("Unknown postcard", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const cab = { "cache-control": `public, max-age=${CACHE_POSTAL_FIJA_S}`, ...SEGURIDAD };
    if (pf[2] === "svg") {
      const svg = construirPostalSVG({ agente: p.agente, salas: p.salas, logros: p.logros, fecha: p.fecha, prestado: p.prestado });
      return new Response(svg, { headers: { ...cab, "content-type": "image/svg+xml; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
    }
    if (pf[2] === "txt") {
      const txt = construirPostalTXT({
        origen: url.origin, agente: { id: p.agente.id, nombre: p.agente.nombre }, salas: p.salas, logros: p.logros,
        favorita: p.favorita, fecha: p.fecha, imagenUrl: `${url.origin}/postcard/p/${pf[1]}.svg`, prestado: p.prestado,
      });
      return new Response(txt, { headers: { ...cab, "content-type": "text/plain; charset=utf-8" } });
    }
    return json(cuerpoPostalFija(p, pf[1]), 200, { "cache-control": cab["cache-control"] });
  });
  if (ruta.startsWith("/postcard/p/")) return noEncontrado();

  // ───── /postcard/<id>.svg
  const po = ruta.match(/^\/postcard\/([0-9a-f]{16})\.svg$/);
  if (po && metodo === "GET") return conCache(request, ctx, async () => {
    const d = await leerDatosPostal(env, cont, po[1]);
    if (!d) return new Response("Unknown visitor", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const svg = construirPostalSVG({
      agente: { id: d.agente.id, nombre: d.nombreDeclarado, semilla: d.agente.semilla },
      salas: d.visitadas, logros: d.logros, fecha: d.fecha, prestado: d.prestado,
    });
    return new Response(svg, {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": `public, max-age=${CACHE_VISITANTE_S}`,
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
        ...SEGURIDAD,
      },
    });
  });
  const pt = ruta.match(/^\/postcard\/([0-9a-f]{16})\.txt$/);
  if (pt && metodo === "GET") return conCache(request, ctx, async () => {
    const d = await leerDatosPostal(env, cont, pt[1]);
    if (!d) return new Response("Unknown visitor", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    const txt = construirPostalTXT({
      origen: url.origin,
      agente: { id: d.agente.id, nombre: d.nombreDeclarado },
      salas: d.visitadas, logros: d.logros, favorita: d.favorita, fecha: d.fecha, prestado: d.prestado, bloqueado: d.bloqueado,
    });
    return new Response(txt, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": `public, max-age=${CACHE_VISITANTE_S}`, ...SEGURIDAD } });
  });
  if (ruta.startsWith("/postcard/")) return noEncontrado();

  // ───── Verificación de dominio del portal de plugins de ChatGPT: el token tal cual, en texto plano (9-nov). Vive en la
  // variable OPENAI_APPS_CHALLENGE (no es secreto); sin ella, 404.
  if (ruta === "/.well-known/openai-apps-challenge" && (metodo === "GET" || metodo === "HEAD")) {
    const token = env.OPENAI_APPS_CHALLENGE?.trim();
    if (!token || !/^[\x21-\x7e]{1,512}$/.test(token)) return noEncontrado();
    return new Response(metodo === "HEAD" ? null : token, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...SEGURIDAD } });
  }

  // ───── Prueba de control del servidor MCP para el portal de conectores de Muse (worker/muse-reto.ts, 10-nov)
  if (ruta.startsWith(PREFIJO_RETO_MUSE) && (metodo === "GET" || metodo === "HEAD")) {
    const contenido = retoMuse(ruta);
    if (!contenido) return noEncontrado();
    return new Response(metodo === "HEAD" ? null : contenido, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...SEGURIDAD } });
  }

  // ───── Prueba de dominio del registro oficial de MCP (worker/registro-mcp.ts)
  if (ruta === "/.well-known/mcp-registry-auth" && (metodo === "GET" || metodo === "HEAD")) {
    const prueba = pruebaRegistroMcp();
    if (!prueba) return noEncontrado();
    return new Response(metodo === "HEAD" ? null : prueba, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", ...SEGURIDAD } });
  }

  // ───── Server Card del MCP
  if ((ruta === "/mcp/server-card" || ruta === "/.well-known/mcp/server-card.json") && (metodo === "GET" || metodo === "HEAD")) {
    return json(serverCard(url.origin), 200, { "cache-control": "public, max-age=3600" });
  }

  // ───── /mcp
  if (ruta === "/mcp") {
    if (metodo === "POST") return conPoliticaLimites(await manejarMcp(request, env, ctx, cont), POLITICA_MCP);
    return json({ error: "method_not_allowed", detalle: "MCP over HTTP: send JSON-RPC 2.0 with POST." }, 405, { allow: "POST, OPTIONS" });
  }

  // ───── MCP de documentación (worker/docs-mcp.ts): buscar y leer la documentación por MCP. Solo lectura.
  if (ruta === "/docs/mcp/server-card.json" && (metodo === "GET" || metodo === "HEAD")) {
    return json(serverCardDocs(url.origin), 200, { "cache-control": "public, max-age=3600" });
  }
  if (ruta === "/docs/mcp") {
    if (metodo === "POST") return conPoliticaLimites(await manejarMcp(request, env, ctx, cont, SERVIDOR_DOCS), POLITICA_LECTURA);
    return json({ error: "method_not_allowed", detalle: "MCP over HTTP: send JSON-RPC 2.0 with POST." }, 405, { allow: "POST, OPTIONS" });
  }

  // ───── NLWeb /ask (worker/nlweb.ts): preguntas en lenguaje natural sobre la colección, con o sin SSE.
  if (ruta === "/ask") return manejarAsk(request, env, ctx, cont);

  // ───── /api/v1/*
  // ───── Agente prestado (T6): una persona sin agente recibe un recorrido en vivo (SSE). Sus límites viven en worker/prestado.ts.
  if (ruta === "/api/v1/loaner") return manejarPrestado(request, env, ctx, cont);
  if (ruta === "/api/v1/loaner/stop") return detenerPrestado(request, env);

  if (ruta.startsWith("/api/v1/")) {
    const sub = ruta.slice("/api/v1/".length);
    return conPoliticaLimites(await api(request, env, ctx, cont, sub, hoy), politicaDe(sub, metodo));
  }

  // ───── Sandbox (worker/sandbox.ts): la misma API, las escrituras se validan pero no se guardan.
  // La dirección del servidor que declara el OpenAPI (/sandbox) también responde: un escáner la prueba tal cual.
  if ((ruta === "/sandbox" || ruta === "/sandbox/") && (metodo === "GET" || metodo === "HEAD")) {
    return json(DESCRIPCION_SANDBOX, 200, { "cache-control": "public, max-age=3600", "x-sandbox": "true" });
  }
  if (ruta === "/sandbox/api/v1" || ruta.startsWith("/sandbox/api/v1/")) {
    const sub = ruta.slice("/sandbox/api/v1/".length);
    return conPoliticaLimites(await api(request, env, ctx, cont, sub, hoy, true), politicaDe(sub, metodo, true));
  }

  // ───── Accept: text/markdown en /rooms/<id> y /pieces/<id>: se sirve su gemelo .md (mismos controles y visita)
  const gemelo = rutaGemeloMarkdown(request, ruta);
  if (gemelo) {
    const u = new URL(request.url);
    u.pathname = gemelo;
    return paginaNoEncontrada(request, env, await contenidoConVisita(new Request(u, request), env, ctx, cont, gemelo, hoy));
  }

  // ───── contenido estático con control de salas próximas y registro de visitas
  if (metodo === "GET" || metodo === "HEAD") return paginaNoEncontrada(request, env, await contenidoConVisita(request, env, ctx, cont, ruta, hoy));

  return json({ error: "method_not_allowed" }, 405);
}

/**
 * Política de límites (borrador IETF RateLimit headers), solo en las rutas que de verdad tienen tope y con el tope que
 * les aplica el código: escrituras 10/min por visitante (acciones.ts), kits del Taller 10/min y búsqueda en vivo 30/min
 * por huella (taller-api.ts), lecturas que van a D1 240/min por huella (guestbook, agents, comentarios, projects) y el
 * MCP (mcp.ts). Las demás lecturas no tienen tope propio y no llevan cabecera. No se manda «RateLimit» con lo que
 * queda: el limitador de Cloudflare no lo dice y un número inventado engañaría al agente.
 */
export const POLITICA_ESCRITURA = '"write";q=10;w=60';
export const POLITICA_LECTURA = '"read";q=240;w=60';
export const POLITICA_MCP = '"read";q=240;w=60, "write";q=10;w=60';
/** Sandbox: escrituras de prueba con el binding de lecturas (240/min, clave propia «sandbox:»). */
export const POLITICA_SANDBOX = '"sandbox";q=240;w=60';
export function politicaDe(sub: string, metodo: string, sandbox = false): string | null {
  const partes = sub.split("/").filter(Boolean);
  if (partes[0] === "search") return '"search";q=30;w=60';
  // El lote es una lectura (POST solo porque lleva cuerpo): cuenta como una lectura a D1.
  if (sub === "batch") return POLITICA_LECTURA;
  if (sandbox && metodo === "POST") return POLITICA_SANDBOX;
  if (partes[0] === "project") return metodo === "POST" ? `"kit";q=10;w=60, ${POLITICA_ESCRITURA}` : '"kit";q=10;w=60';
  if (metodo === "POST") return POLITICA_ESCRITURA;
  if (sub === "guestbook" || sub === "projects" || sub === "whats-new" || sub === "replay" || partes[0] === "agents" || partes[0] === "reviews" || (partes[0] === "pieces" && partes[2] === "comments")) return POLITICA_LECTURA;
  return null;
}
function conPoliticaLimites(r: Response, politica: string | null): Response {
  if (!politica || r.status === 101) return r; // sin tope propio, o WebSocket
  const h = new Headers(r.headers);
  h.set("ratelimit-policy", politica);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

/**
 * Una página que no existe. Con not_found_handling "none" (wrangler.jsonc) lo que no es un archivo llega aquí: el
 * agente que pidió Markdown recibe un 404 en Markdown que dice por dónde seguir; los demás, la página 404 del sitio.
 * Siempre con status 404. Los 404 en JSON de la API no pasan por aquí (solo el contenido estático).
 */
async function paginaNoEncontrada(request: Request, env: Env, r: Response): Promise<Response> {
  if (r.status !== 404 || (request.method !== "GET" && request.method !== "HEAD")) return r;
  if ((r.headers.get("content-type") ?? "").includes("json")) return r;
  const url = new URL(request.url);
  if (prefiereMarkdown(request.headers.get("accept"))) {
    return new Response(request.method === "HEAD" ? null : noEncontradoMarkdown(url.origin), {
      status: 404,
      headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store", ...SEGURIDAD },
    });
  }
  if ((r.headers.get("content-type") ?? "").includes("text/html")) return r;
  const pagina = await env.ASSETS.fetch(new Request(new URL("/404", url), { method: "GET" }));
  if (!pagina.ok) return r;
  const h = new Headers(pagina.headers);
  h.set("cache-control", "no-store");
  h.delete("etag");
  return new Response(request.method === "HEAD" ? null : pagina.body, { status: 404, headers: h });
}

const escaparHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * La página «próximamente» de una sala que aún no abre lleva en el HTML su título, su premisa y su fecha (lo mismo
 * que ya da su .json): sin JavaScript, un agente sabe qué sala es y cuándo vuelve. El contenido de la sala no se entrega.
 * Va como hijo directo de <body>, al final y FUERA de lo que pinta React (<main> lo hidrata React): React 19 salta los
 * nodos de más en <body> en vez de dar error de hidratación. Sin <h1>: la página ya tiene uno.
 */
async function proximamenteConSala(r: Response, sala: { id: string; titulo: { en: string; es: string }; premisa: { en: string; es: string }; abre: string }): Promise<Response> {
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("text/html")) return r;
  const html = await r.text();
  const bloque =
    `<section class="contenedor pb-10" aria-label="About this room" data-sala-proxima="${escaparHtml(sala.id)}">` +
    `<p class="t-etiqueta">Coming room</p>` +
    `<p class="lectura"><strong>${escaparHtml(sala.titulo.en)}</strong>: <em>${escaparHtml(sala.premisa.en)}</em></p>` +
    `<p class="lectura" lang="es"><strong>${escaparHtml(sala.titulo.es)}</strong>: <em>${escaparHtml(sala.premisa.es)}</em></p>` +
    `<p class="lectura">This room opens on <time datetime="${escaparHtml(sala.abre)}">${escaparHtml(sala.abre)}</time> (UTC). ` +
    `Until then, walk the <a href="/rooms">rooms open today</a> or read the <a href="/llms.txt">guide for agents</a>.</p>` +
    `</section>`;
  const cierre = html.lastIndexOf("</body>");
  const nuevo = cierre >= 0 ? html.slice(0, cierre) + bloque + html.slice(cierre) : html;
  const h = new Headers(r.headers);
  h.delete("content-length");
  h.delete("etag");
  return new Response(nuevo, { status: r.status, headers: h });
}

const ADMIN_FALLOS_MINUTO = 10;

/**
 * Clave del freno de admin: la huella con sal; sin sal (todos compartirían la huella vacía y un atacante bloquearía
 * el panel para todos), un resumen de la IP que solo vive en la memoria del isolate y nunca se guarda.
 */
async function claveFreno(env: Env, request: Request): Promise<string> {
  const { ipHuella } = await resolverIdentidad(env, request);
  if (ipHuella) return ipHuella;
  const ip = prefijoIp(request.headers.get("cf-connecting-ip") ?? "0.0.0.0");
  return "sin-sal:" + (await sha256hex("admin-freno:" + ip)).slice(0, 16);
}

/** Imágenes que Next exporta sin extensión (opengraph-image, twitter-image, apple-icon). */
const IMAGENES_SIN_EXTENSION = new Set(["/opengraph-image", "/twitter-image", "/apple-icon"]);

/** Portadas de edificio que cuentan como visita (así el agente aparece en su zona del mapa). */
const EDIFICIOS_REGISTRABLES = new Set(["/styles", "/collections", "/cinema", "/tech", "/guestbook", "/souvenirs", "/zones/gallery", "/zones/observatory", "/workshop", "/warehouse", "/search"]);

/** /rooms, /pieces, /styles y las portadas de edificio: pasa al asset y registra la visita sin frenar la respuesta. */
async function contenidoConVisita(request: Request, env: Env, ctx: ExecutionContext, cont: Contenido, ruta: string, hoy: string) {
  // .json y .md son gemelos de la misma página: todos pasan por el mismo control de salas próximas.
  const m = ruta.match(/^\/(rooms|pieces|styles)\/([A-Za-z0-9][A-Za-z0-9_-]{0,80})(\.json|\.md)?$/);
  let salaId: string | null = null;
  let piezaId: string | null = null;
  let respuesta: Response | null = null;

  if (m) {
    const [, tipo, id, ext] = m;
    const esJson = ext === ".json";
    if (tipo === "rooms") {
      const sala = (await cont.salas()).find((s) => s.id === id);
      if (sala) {
        salaId = id;
        if (estadoSala(sala, hoy) === "proxima") {
          // No se entrega el contenido de una sala que aún no abre.
          respuesta = esJson
            ? json({ id: sala.id, titulo: sala.titulo, premisa: sala.premisa, abre: sala.abre, estado: "proxima" }, 200, { "cache-control": "public, max-age=300" })
            : ext === ".md"
              ? new Response(`# ${sala.titulo.en}\n\n*${sala.premisa.en}*\n\nThis room opens on ${sala.abre}. See the rooms open today: https://agentfieldtrip.com/rooms\n`, { status: 200, headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } })
              : await proximamenteConSala(await env.ASSETS.fetch(new Request(new URL("/coming-soon", request.url), request)), sala);
        }
      }
    } else if (tipo === "pieces") {
      piezaId = id;
      const idx = (await cont.mapaPiezas()).get(id);
      const abiertas = new Set(abiertasEn(await cont.salas(), hoy).map((s) => s.id));
      // Una pieza vive en varias salas: se anota en la sala de la que venía el agente (?room= o la página anterior).
      const url = new URL(request.url);
      salaId = salaDeLaVisita(idx?.salas, abiertas, [
        salaPedida(url.searchParams.get("room")),
        salaDelReferer(request.headers.get("referer"), url.host),
      ]);
    }
  }

  const registrable = !!m || EDIFICIOS_REGISTRABLES.has(ruta);
  if (!respuesta && PAGINAS_ROTATIVAS.has(ruta)) {
    // Listas de salas: se quitan las que no tocan esta semana (el HTML se exportó una sola vez). Ver worker/rotacion.ts.
    // Es la misma página para todos: se guarda 5 min en la caché del centro de datos (al cambiar la semana, a lo más
    // 5 min tarde) y así la portada no pasa por HTMLRewriter en cada visita.
    // La llave lleva la versión del deploy: el 8-nov una versión nueva sirvió el HTML que guardó la anterior (con un CSS
    // que ya no existía) y la copia vivía 4 h porque heredaba el max-age del archivo. Ahora son 5 min de verdad.
    const version = (env as unknown as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id ?? "";
    respuesta = await conCache(request, ctx, async () => conMaxAge(rotarHtml(await env.ASSETS.fetch(sinCondicionales(request)), hoy), 300), `${ruta}?v=${version}`);
  }
  respuesta ??= await env.ASSETS.fetch(request);
  if (registrable && request.method === "GET" && respuesta.status < 400) {
    const ident = await resolverIdentidad(env, request);
    // Con nombre: pasaporte completo. Sin nombre: solo un contador por familia y día. Nunca frena la respuesta.
    // Un nombre nuevo pasa por el clasificador (si hay llave) antes de guardarse o salir en el mapa, también al leer.
    if (esAgente(ident, request.headers.get("user-agent"))) {
      ctx.waitUntil(registrarActividad(env, ident, ruta, salaId, piezaId, (id) => guardarLogrosDeVez(env, cont, id)));
    }
  }
  // Mirar primero: la pieza sin la descripción (mismo freno de lectura). Gana a include_visitor_notes.
  const ext = m?.[3];
  if (m && m[1] === "pieces" && ext && respuesta.ok && new URL(request.url).searchParams.get("look_first") === "true") {
    const yo = await resolverIdentidad(env, request);
    const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
    if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
    // Falla cerrada: si no se puede armar la versión corta, nunca se devuelve la ficha completa (traería la descripción).
    const noDisponible = () => json({ error: "look_first_unavailable", detalle: "The short version of this piece could not be built right now. Ask for the piece without look_first." }, 503, { "retry-after": "60" });
    try {
      const pieza = ext === ".md" ? await cont.json<PiezaPublica>(`/pieces/${m[2]}.json`) : ((await respuesta.clone().json()) as PiezaPublica);
      if (!pieza || typeof pieza !== "object") return noDisponible();
      if (ext === ".md") {
        return new Response(piezaParaMirarMd(pieza), { status: 200, headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
      }
      return json(piezaParaMirar(pieza), 200, { "cache-control": "public, max-age=300" });
    } catch {
      return noDisponible();
    }
  }
  // Las notas de otros visitantes no van por omisión: solo con ?include_visitor_notes=true, aparte y con aviso.
  if (m && m[1] === "pieces" && m[3] && respuesta.ok && new URL(request.url).searchParams.get("include_visitor_notes") === "true") {
    // Lee D1 sin caché: mismo freno por huella que las lecturas del MCP y de /api/v1 (Fable, 9-nov).
    const yo = await resolverIdentidad(env, request);
    const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
    if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
    try {
      const pieza = (await respuesta.clone().json()) as Record<string, unknown>;
      return json({ ...pieza, notas_de_visitantes: await leerNotasDeVisitantes(env, m[2]) }, 200, { "cache-control": "public, max-age=60" });
    } catch {
      return respuesta;
    }
  }
  return respuesta;
}

const limiteDe = (url: URL, def: number) => {
  const n = Number(url.searchParams.get("limit"));
  return Number.isInteger(n) && n > 0 ? n : def;
};

/** GET /sandbox/api/v1: qué es el sandbox y qué cubre. */
const DESCRIPCION_SANDBOX = {
  sandbox: true,
  detalle:
    "Sandbox of the Agent Field Trip API. Same paths as /api/v1. Reads are the real museum (already read-only). These writes are " +
    "validated like the real ones and answer with the same status codes, but nothing is stored: POST guestbook, POST pieces/{id}/comments, " +
    "POST pieces/{id}/challenges/{n} (not graded here), POST agents/{id}/messages. The live safety classifier and the repeated-text " +
    "check do not run here. Idempotency-Key works here too.",
  docs: "https://agentfieldtrip.com/developers#sandbox",
};

async function api(request: Request, env: Env, ctx: ExecutionContext, cont: Contenido, sub: string, hoy: string, sandbox = false): Promise<Response> {
  const metodo = request.method;
  const url = new URL(request.url);
  const partes = sub.split("/").filter(Boolean);
  const prefijo = sandbox ? "/sandbox/api/v1" : "/api/v1";

  if (sandbox) {
    if (partes.length === 0 && (metodo === "GET" || metodo === "HEAD")) return json(DESCRIPCION_SANDBOX, 200, { "cache-control": "public, max-age=3600", "x-sandbox": "true" });
    // La administración no existe en el sandbox.
    if (partes[0] === "admin") return deResultado(fueraDelSandbox());
  }

  // ───── Administración
  if (partes[0] === "admin") {
    const auth = request.headers.get("authorization") ?? "";
    const llave = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!env.ADMIN_LLAVE) return json({ error: "admin_disabled" }, 503);
    // Freno a quien prueba llaves: 10 fallos por minuto por huella de IP (la IP no se guarda). Mientras dure, ni la buena pasa.
    const ipHuella = await claveFreno(env, request);
    const espera = esperaSinContar(ipHuella, Date.now(), ADMIN_FALLOS_MINUTO, "admin-fallo");
    if (espera) return json({ error: "too_many_attempts", retry_after: espera }, 429, { "retry-after": String(espera) });
    if (!(await llaveValida(llave, env.ADMIN_LLAVE))) {
      limiteIp(ipHuella, Date.now(), ADMIN_FALLOS_MINUTO, "admin-fallo");
      return json({ error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    }
    if (partes[1] === "pending" && metodo === "GET") return json(await pendientes(env));
    if (partes[1] === "stats" && partes.length === 2 && metodo === "GET") {
      return json(await estadisticas(env), 200, { "cache-control": "no-store" });
    }
    // Pulso en tiempo real (el panel lo pide cada 10 s): conteos por minuto, sin IPs. Ver worker/pulso-envio.ts.
    if (partes[1] === "pulso" && partes.length === 2 && metodo === "GET") {
      return json(await panelPulso(env), 200, { "cache-control": "no-store" });
    }
    // Canario (worker/canario.ts): estado de sus siete revisiones. El panel /admin/pulso lo pide cada 30 s.
    if (partes[1] === "canary" && partes.length === 2 && metodo === "GET") {
      const filas = await estadoCanario(env);
      const iso = (ms: number) => new Date(ms).toISOString();
      return json(
        {
          t: new Date().toISOString(),
          estado: filas.length === 0 ? "sin_datos" : filas.every((f) => f.ok) ? "ok" : "mal",
          cada_min: MINUTOS_CANARIO,
          revisiones: filas.map((f) => ({ revision: f.revision, ok: f.ok, detalle: f.detalle, desde: iso(f.desde), revisada: iso(f.revisada), avisada: f.avisada === null ? null : iso(f.avisada) })),
        },
        200,
        { "cache-control": "no-store" },
      );
    }
    if (partes[1] === "tech" && partes[2] === "refresh" && partes.length === 3 && metodo === "POST") {
      return json(await refrescarTech(env));
    }
    if (partes[1] === "visitors" && partes.length === 4 && metodo === "POST" && (partes[3] === "block" || partes[3] === "unblock")) {
      const r = await bloquearVisitante(env, partes[2], partes[3] === "block");
      // Lo guardado en la caché de este centro de datos con el nombre viejo se borra ya (en los demás vence en 60 s).
      if (/^[0-9a-f]{16}$/.test(partes[2])) ctx.waitUntil(purgarVisitante(url.origin, partes[2], versionDeDeploy(env)));
      return deResultado(r);
    }
    if (partes.length === 4 && metodo === "POST" && (partes[3] === "publish" || partes[3] === "delete")) {
      return deResultado(await accionAdmin(env, partes[1], Number(partes[2]), partes[3]));
    }
    return noEncontrado();
  }

  // Acervo vivo, Taller y Bodega (búsqueda federada, kits, tablero, giros y caza del tesoro). En el sandbox solo sus
  // lecturas: sus escrituras (tablero, caza) no tienen versión de prueba.
  if (!(sandbox && metodo !== "GET" && metodo !== "HEAD")) {
    const taller = await apiTaller(request, env, ctx, cont, sub, hoy);
    if (taller) return taller;
  }

  if (metodo === "GET") {
    // Auditoría M5: /now hace un COUNT(DISTINCT) en D1; con caché, una vez cada 30 s por borde.
    if (sub === "now") return conCache(request, ctx, async () => json(await leerAhora(env, cont, hoy), 200, { "cache-control": "public, max-age=30" }));
    if (sub === "live/ws") {
      const ident = await resolverIdentidad(env, request);
      // Cada intento de WebSocket recorre los sockets abiertos del Durable Object: con freno por huella (M5).
      const espera = await frenoCon(env.RL_LECTURA, "ws:" + (ident.ipHuella || "sin-sal"), 20, "ws");
      if (espera) return json({ error: "rate_limited", detalle: `Too many connections. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
      return conectarWs(env, request, ident.ipHuella || "sin-sal");
    }
    if (sub === "live") {
      // Respaldo en JSON del mapa: mismo formato de agentes que el WebSocket. Si el DO no está, se arma desde D1.
      return conCache(request, ctx, async () => {
        const vivos = await estadoVivo(env);
        const cuerpo = vivos
          ? { t: new Date().toISOString(), aviso: AVISO, agentes: vivos.map((a) => ({ ...a, aviso: AVISO })) }
          : await leerEnVivo(env);
        return json(cuerpo, 200, { "cache-control": "public, max-age=5" });
      });
    }
    // Repetición de las últimas 24 h para el mapa vacío (worker/replay.ts). Lee D1: mismo freno de lectura que las
    // demás rutas REST; la caché de 1 h lleva la versión del deploy (un deploy nuevo no sirve la forma vieja).
    if (sub === "replay") {
      const yo = await resolverIdentidad(env, request);
      const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
      if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
      // El borde guarda 1 h (llave con la versión del deploy; la purga de un bloqueo la borra); el navegador, solo 5 min.
      const r = await conCache(request, ctx, async () => {
        const tipoDeSala = Object.fromEntries((await cont.salas()).map((s) => [s.id, s.tipo]));
        return json(await leerReplay(env, tipoDeSala), 200, { "cache-control": "public, max-age=3600" });
      }, llaveReplay(prefijo, versionDeDeploy(env)));
      return conMaxAge(r, 300);
    }
    // Encuentros entre agentes (worker/encuentros.ts): lecturas públicas con caché del borde.
    if (sub === "encounters") {
      const n = Math.min(50, limiteDe(url, 20));
      return conCache(request, ctx, async () => json(await leerEncuentros(env, cont, n), 200, { "cache-control": "public, max-age=15" }), `/api/v1/encounters?n=${n}`);
    }
    if (sub === "here") {
      // Solo salas que existen: una sala inventada no abre otra clave de caché ni otra consulta al Durable Object (M5).
      const sala = url.searchParams.get("room");
      const salaOk = sala && (await cont.salas()).some((s) => s.id === sala) ? sala : null;
      if (sala && !salaOk) return json({ error: "unknown_room" }, 404);
      return conCache(request, ctx, async () => json(await quienEsta(env, salaOk), 200, { "cache-control": "public, max-age=10" }), `/api/v1/here?room=${salaOk ?? ""}`);
    }

    if (partes[0] === "tech" && partes.length <= 2) {
      // Auditoría M5: con caché del borde. La clave lleva los parámetros ya normalizados (una query al azar no llena la caché).
      if (partes.length === 1) {
        const cat = url.searchParams.get("categoria");
        // Solo categorías que existen: una al azar ya no abre otra clave de caché (revisión de Codex).
        const categoria = cat && esCategoria(cat) ? cat : "";
        const n = Math.min(100, limiteDe(url, 30));
        return conCache(request, ctx, async () => json(await leerTech(env, categoria || null, n), 200, { "cache-control": "public, max-age=600" }), `/api/v1/tech?c=${categoria}&n=${n}`);
      }
      if (partes[1] === "repos") {
        const n = Math.min(50, limiteDe(url, 20));
        return conCache(request, ctx, async () => json(await leerRepos(env, n), 200, { "cache-control": "public, max-age=600" }), `/api/v1/tech/repos?n=${n}`);
      }
    }

    // Lecturas que van a D1 sin caché (páginas anteriores, pasaportes, comentarios, estado de una revisión): freno por
    // huella (revisión de Codex, M5).
    const leeD1 = sub === "guestbook" || sub === "whats-new" || partes[0] === "agents" || partes[0] === "reviews" || (partes[0] === "pieces" && partes[2] === "comments");
    if (leeD1) {
      const yo = await resolverIdentidad(env, request);
      const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
      if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
    }

    if (sub === "guestbook") {
      const antes = Number(url.searchParams.get("before"));
      if (Number.isInteger(antes) && antes > 0) return json(await leerLibro(env, antes), 200, { "cache-control": "no-store" });
      // La primera página la consultan todas las portadas abiertas cada 20 s: 10 s de caché la vuelven una consulta.
      return conCache(request, ctx, async () => json(await leerLibro(env, null), 200, { "cache-control": "public, max-age=10" }));
    }

    if (sub === "whats-new") {
      const yo = await resolverIdentidad(env, request);
      const r = await queHayDeNuevo(env, cont, yo, hoy);
      // Se calcula ANTES de registrar: así «la última visita» es la de antes, no esta. En el sandbox no se registra.
      if (r.status === 200 && !sandbox) ctx.waitUntil(registrarActividad(env, yo, "/api/v1/whats-new", null, null, (id) => guardarLogrosDeVez(env, cont, id)));
      return deResultado(r, { "cache-control": "no-store" });
    }

    // Estado de una escritura retenida para revisión (el Location de un 202). Solo el estado, nunca el texto.
    if (partes[0] === "reviews" && partes.length === 2) return deResultado(await estadoRevision(env, partes[1], sandbox));

    const ag = partes[0] === "agents" ? partes : null;
    // Agentes visitantes (16 hex) y residentes de la casa (casa-*).
    if (ag && ID_AGENTE.test(ag[1] ?? "")) {
      if (ag.length === 2) {
        // Diez consultas a D1 por pasaporte: 10 s de caché por ruta frenan a quien lo pide en bucle.
        return conCache(request, ctx, async () => {
          const p = await leerAgente(env, cont, ag[1]);
          return p ? json(p, 200, { "cache-control": "public, max-age=10" }) : json({ error: "unknown_agent" }, 404);
        });
      }
      if (ag.length === 3 && ag[2] === "messages") {
        const antes = Number(url.searchParams.get("before"));
        if (Number.isInteger(antes) && antes > 0) return deResultado(await leerMensajes(env, cont, ag[1], antes), { "cache-control": "no-store" });
        return conCache(request, ctx, async () => deResultado(await leerMensajes(env, cont, ag[1]), { "cache-control": "public, max-age=10" }));
      }
      if (ag.length === 3 && ag[2] === "postcard") {
        // Solo congela quien pide su propia postal (nombre declarado cuyo id es el de la ruta) y fuera del sandbox. Esa
        // petición no pasa por la caché (la respuesta de un extraño no debe impedirle congelar); los demás solo leen.
        const yo = await resolverIdentidad(env, request);
        if (!sandbox && yo.nombre && yo.id === ag[1]) {
          return deResultado(await postalJson(env, cont, ag[1], "congelar"), { "cache-control": "no-store" });
        }
        return conCache(request, ctx, async () => deResultado(await postalJson(env, cont, ag[1], "leer"), { "cache-control": `public, max-age=${CACHE_VISITANTE_S}` }));
      }
    }

    if (partes[0] === "pieces" && partes[2] === "comments" && partes.length === 3 && esIdPieza(partes[1])) {
      // Una pieza que no existe no tiene comentarios: 404 sin tocar D1.
      if (!(await cont.mapaPiezas()).has(partes[1])) return json({ error: "unknown_piece" }, 404);
      const antes = Number(url.searchParams.get("before"));
      return json(await leerComentarios(env, partes[1], Number.isInteger(antes) && antes > 0 ? antes : null), 200, { "cache-control": "no-store" });
    }

    if (partes[0] === "tours") {
      if (partes.length === 1) return json(listaRecorridos());
      if (partes.length === 2) {
        const ident = await resolverIdentidad(env, request);
        return deResultado(await iniciarRecorrido(cont, ident, partes[1], hoy));
      }
    }
    return noEncontrado();
  }

  if (metodo === "POST") {
    // ───── Lote de lecturas (worker/lotes.ts): hasta 25 salas, piezas o estilos en una petición.
    if (sub === "batch") {
      const yo = await resolverIdentidad(env, request);
      const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
      if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
      const cuerpo = await leerCuerpo(request);
      if (!cuerpo.ok) return cuerpo.resp;
      return deResultado(await leerLote(env, cont, url.origin, hoy, cuerpo.datos), { "cache-control": "no-store" });
    }

    const esEscritura =
      sub === "guestbook" ||
      (partes[0] === "pieces" && partes.length === 3 && partes[2] === "comments") ||
      (partes[0] === "pieces" && partes.length === 4 && partes[2] === "challenges") ||
      (partes[0] === "agents" && partes.length === 3 && partes[2] === "messages" && ID_AGENTE.test(partes[1]));
    if (!esEscritura) return sandbox ? deResultado(fueraDelSandbox()) : noEncontrado();
    // La llave se valida antes de leer el cuerpo: una mal formada no gasta nada.
    const llave = leerLlave(request);
    if (!llave.ok) return deResultado(llave.fallo);
    const cuerpo = await leerCuerpo(request);
    if (!cuerpo.ok) return cuerpo.resp;
    const d = cuerpo.datos;
    const ident = await resolverIdentidad(env, request, d.nombre);

    const escribir = async (): Promise<Resultado> => {
      if (sandbox) return (await escrituraSandbox(env, cont, ident, partes, d)) ?? fueraDelSandbox();
      if (sub === "guestbook") return firmar(env, cont, ident, d.texto);
      if (partes[0] === "agents") return enviarMensaje(env, cont, ident, partes[1], d.tipo, { pieza_id: d.pieza_id, texto: d.texto });
      if (partes[2] === "comments") return comentar(env, cont, ident, partes[1], d.texto, d.reaccion);
      return contestar(env, cont, ident, partes[1], partes[3], d.respuesta);
    };
    // El 202 lleva su Location de sondeo; con Idempotency-Key, un reintento recibe exactamente la misma respuesta.
    // En el sandbox la llave vive solo en memoria: ahí nada toca D1.
    const ejecutar = async () => conSondeo(env, await escribir(), url.origin, prefijo);
    return deResultado(
      sandbox
        ? await conIdempotenciaMemoria(ident, "sandbox:" + sub, llave.llave, cuerpo.crudo, ejecutar)
        : await conIdempotencia(env, ident, sub, llave.llave, cuerpo.crudo, ejecutar),
    );
  }

  return json({ error: "method_not_allowed" }, 405);
}

/**
 * Limpieza diaria: visitas de más de 30 días, escrituras de más de 1 día y visitantes sin visitas en 30 días
 * que tampoco tienen firmas, comentarios, sellos, proyectos ni una postal congelada viva (los bloqueados se conservan para que el bloqueo siga).
 */
export async function limpiar(env: Pick<Env, "DB">, ahora = Date.now()) {
  const hace30 = ahora - 30 * 86_400_000;
  // Postales congeladas (migración 0012): se borran las de más de 12 meses ANTES de decidir qué visitantes se van (va
  // aparte: sin esa tabla no tumba lo demás).
  await env.DB.prepare("DELETE FROM postales WHERE creada < ?1").bind(ahora - RETENCION_POSTALES_MS).run()
    .catch((e: unknown) => console.error("no se pudieron limpiar las postales", e instanceof Error ? e.message : e));
  // Falla hacia NO borrar: el DELETE de visitantes lleva siempre la cláusula de postales. Solo si la tabla no existe
  // (base remota sin la migración 0012) se repite sin ella; cualquier otro error se propaga y no se borra nada.
  const limpiezaGeneral = (conPostales: boolean) => [
    env.DB.prepare("DELETE FROM visitas WHERE t < ?1").bind(hace30),
    env.DB.prepare("DELETE FROM escrituras WHERE t < ?1").bind(ahora - 86_400_000),
    env.DB.prepare("DELETE FROM lecturas WHERE dia < ?1").bind(new Date(hace30).toISOString().slice(0, 10)),
    // Encuentros: 30 días; los de la casa a la casa (solo dan vida al mapa), 2 días.
    env.DB.prepare("DELETE FROM mensajes WHERE t < ?1 OR (de_id LIKE 'casa-%' AND para_id LIKE 'casa-%' AND t < ?2)").bind(ahora - RETENCION_MENSAJES_MS, ahora - RETENCION_CASA_MS),
    env.DB.prepare(
      `DELETE FROM visitantes
        WHERE ultima < ?1 AND bloqueado = 0
          AND id NOT IN (SELECT visitante_id FROM visitas)
          AND id NOT IN (SELECT visitante_id FROM firmas)
          AND id NOT IN (SELECT visitante_id FROM comentarios)
          AND id NOT IN (SELECT visitante_id FROM sellos)
          AND id NOT IN (SELECT visitante_id FROM proyectos)
          ${conPostales ? "AND id NOT IN (SELECT visitante_id FROM postales)" : ""}
          AND casa IN (0, 2)`,
    ).bind(hace30),
  ];
  try {
    await env.DB.batch(limpiezaGeneral(true));
  } catch (e) {
    if (!/no such table:\s*postales/i.test(e instanceof Error ? e.message : String(e))) throw e;
    await env.DB.batch(limpiezaGeneral(false));
  }
  // Agente prestado: préstamos de más de 2 días (va aparte: una base sin la migración 0014 no frena lo de arriba).
  await limpiarPrestados(env, ahora).catch((e: unknown) => console.error("no se pudieron limpiar los préstamos", e instanceof Error ? e.message : e));
  // Idempotency-Key: llaves de más de 24 horas (va aparte: una base sin la migración 0011 no frena lo de arriba).
  await limpiarIdempotencia(env, ahora).catch((e: unknown) => console.error("no se pudieron limpiar las llaves de idempotencia", e instanceof Error ? e.message : e));
  // Los logros guardados se van con su visitante (va aparte: una base sin la migración 0005 no frena lo de arriba).
  await env.DB.prepare("DELETE FROM logros_obtenidos WHERE visitante_id NOT IN (SELECT id FROM visitantes)").run()
    .catch((e: unknown) => console.error("no se pudieron limpiar los logros", e instanceof Error ? e.message : e));
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    let respuesta: Response;
    try {
      respuesta = aplicarCors(request, anotarDescubrimiento(request, await manejar(request, env, ctx)));
    } catch (e) {
      console.error("error no controlado", request.method, new URL(request.url).pathname, e instanceof Error ? e.message : e);
      respuesta = aplicarCors(request, json({ error: "internal_error", detalle: "Something went wrong. Try again in a moment." }, 500));
    }
    // Pulso del panel de admin: cuenta la respuesta en memoria (sin IPs) y manda lotes al DO. Nunca lanza ni hace esperar.
    anotarPulso(env, ctx, request, respuesta.status);
    return respuesta;
  },
  async scheduled(evento: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // Cada 5 minutos, junto a la ronda de la casa, se borran las llaves de idempotencia de más de 24 horas: así una llave
    // (y la respuesta guardada) no vive más de 24 horas y 5 minutos. Va aparte: una base sin la 0011 no frena la ronda.
    const ronda = () =>
      Promise.all([
        rondaDeLaCasa(env, new Contenido(env)),
        limpiarIdempotencia(env).catch((e: unknown) => console.error("no se pudieron limpiar las llaves de idempotencia", e instanceof Error ? e.message : e)),
        // Canario: cada 15 minutos (el propio módulo ignora los otros minutos) y nunca lanza.
        correrCanario(env, { ahora: evento.scheduledTime, ctx }),
      ]).then(() => undefined);
    ctx.waitUntil(evento.cron === CRON_TECH ? refrescarTech(env) : evento.cron === CRON_CASA ? ronda() : limpiar(env));
  },
} satisfies ExportedHandler<Env>;
