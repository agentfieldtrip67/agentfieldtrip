/**
 * Rutas REST del acervo vivo, el Taller y la Bodega (todas bajo /api/v1/):
 *   GET  search?q=&tipo=&limit=      búsqueda federada en vivo (solo dominio público, CC0 y obras del gobierno de EUA)
 *   GET  sources                     fuentes en vivo y si están activas
 *   GET  project?idea=&tipo=&format= kit de excursión para una idea (no se guarda nada)
 *   POST project {nombre?, idea, titulo?, tipo?}  kit + (si hay título) entrada en el tablero
 *   GET  projects?before=            tablero de proyectos
 *   GET  twist?n=                    giros al azar
 *   GET  hunt                        búsqueda del tesoro del día
 *   POST hunt {nombre?, fichas[]}    entrega de la búsqueda del tesoro
 */
import { buscarEnVivo, FUENTES_VIVAS } from "./acervo/buscar";
import type { RespuestaBusqueda, TipoMaterial } from "./acervo/tipos";
import type { Contenido } from "./contenido";
import { guardarLogrosDeVez } from "./datos";
import { registrarActividad, resolverIdentidad, salValida } from "./identidad";
import { armarKit, cazaDelDia, fichaCaza, girosAlAzar, kitMarkdown, MAX_MATERIALES_EN_VIVO, validarIdea } from "./taller";
import { entregarCaza, leerTablero, publicarProyecto } from "./taller-acciones";
import { leerTextoLimitado, esJson } from "./cuerpo";
import { frenoCon, limiteIp } from "./limites";
import type { Env, Identidad, Resultado } from "./tipos";
import { GUIAS } from "../src/lib/proyectos";
import { imagenPermitida } from "../src/lib/acervo-vivo";

export const TIPOS_MATERIAL: TipoMaterial[] = ["imagen", "sonido", "pelicula", "libro", "3d", "textura", "mapa"];
const esTipo = (t: unknown): t is TipoMaterial => typeof t === "string" && (TIPOS_MATERIAL as string[]).includes(t);
const esGuia = (g: unknown): g is string => typeof g === "string" && GUIAS.some((x) => x.id === g);

const CABECERAS = { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff" };
const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CABECERAS, ...extra } });
const deResultado = (r: Resultado) => json(r.cuerpo, r.status, r.cabeceras);

/** Fuentes en vivo con su estado de llave (nunca la llave). */
export function fuentesConEstado(env: Pick<Env, "SMITHSONIAN_LLAVE" | "EUROPEANA_LLAVE">) {
  return FUENTES_VIVAS.map((f) => ({ ...f, activa: !f.llave || !!env[f.llave] }));
}

/** Búsqueda en vivo + fichas de la caza del tesoro (si hay sal). La comparten REST y MCP. */
/** `visitante`: id del agente con nombre que busca; sin nombre no hay fichas (la caza pide nombre). */
export async function buscarConFichas(env: Env, consulta: string, tipo: TipoMaterial | undefined, limite: number, hoy: string, visitante: string | null): Promise<RespuestaBusqueda & { caza?: Awaited<ReturnType<typeof cazaDelDia>> & { nota?: string } }> {
  const cruda = await buscarEnVivo(env, consulta, { tipo, limite });
  // Miniaturas solo de dominios conocidos (los mismos que permite la CSP): una fuente no puede colar imágenes de cualquier sitio.
  const r = { ...cruda, resultados: cruda.resultados.map((x) => (x.imagen_url && !imagenPermitida(x.imagen_url) ? { ...x, imagen_url: undefined } : x)) };
  const sal = salValida(env);
  if (!sal || !r.resultados.length) return r;
  if (!visitante) return { ...r, caza: { ...(await cazaDelDia(hoy, sal)), nota: "Search with a visitor name (X-Agent-Name or visitor_name) to get ficha_caza tokens for the treasure hunt." } };
  const resultados = await Promise.all(r.resultados.map(async (x) => ({ ...x, ficha_caza: await fichaCaza(sal, hoy, x, r.consulta, visitante) })));
  return { ...r, resultados, caza: await cazaDelDia(hoy, sal) };
}

/** Cada búsqueda nueva sale a 8-15 acervos ajenos: se frena por huella de IP (en memoria, nunca se guarda) y en total. */
export const BUSQUEDAS_POR_MINUTO = 30;
export const KITS_POR_MINUTO = 10;
const BUSQUEDAS_GLOBALES_MINUTO = 1200;
/**
 * Segundos de espera si se pasó el límite (y cuenta el intento), o 0.
 * Primera capa: los bindings de Rate Limiting de Cloudflare (compartidos entre instancias en cada ubicación):
 * RL_BUSQUEDA por huella de IP y RL_BUSQUEDA_GLOBAL con una sola clave para todo el sitio. Sin ellos (pruebas) se
 * usa la memoria de la instancia, que NO es global.
 */
export async function esperaBusqueda(env: Pick<Env, "RL_BUSQUEDA" | "RL_BUSQUEDA_GLOBAL">, ident: Pick<Identidad, "ipHuella">, ambito: "busqueda" | "kit"): Promise<number> {
  const max = ambito === "kit" ? KITS_POR_MINUTO : BUSQUEDAS_POR_MINUTO;
  const clave = `${ambito}:${ident.ipHuella || "sin-sal"}`;
  if (env.RL_BUSQUEDA) {
    if (!(await env.RL_BUSQUEDA.limit({ key: clave })).success) return 60;
    // El binding cuenta 30 por minuto por clave; el tope más bajo de los kits se sigue llevando en memoria,
    // y después el kit también pasa por el tope de todo el sitio.
    if (ambito === "kit") {
      const espera = limiteIp(ident.ipHuella || "sin-sal", Date.now(), max, ambito);
      if (espera) return espera;
    }
  } else {
    const espera = limiteIp(ident.ipHuella || "sin-sal", Date.now(), max, ambito);
    if (espera) return espera;
  }
  if (env.RL_BUSQUEDA_GLOBAL) {
    // Un kit lanza hasta 5 búsquedas en vivo: cuenta 5 contra el tope del sitio (M6), no 1.
    const veces = ambito === "kit" ? MAX_MATERIALES_EN_VIVO : 1;
    for (let i = 0; i < veces; i++) if (!(await env.RL_BUSQUEDA_GLOBAL.limit({ key: "todo-el-sitio" })).success) return 30;
    return 0;
  }
  return limiteIp("global", Date.now(), BUSQUEDAS_GLOBALES_MINUTO, "busqueda-global");
}
async function frenar(env: Env, ident: Identidad, ambito: "busqueda" | "kit"): Promise<Response | null> {
  const espera = await esperaBusqueda(env, ident, ambito);
  return espera ? json({ error: "rate_limited", detalle: `Too many searches. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) }) : null;
}

/** Registra la visita y, si fue nueva, guarda los logros ganados (así no se pierden cuando se purgan las visitas). */
const registrar = (env: Env, ctx: ExecutionContext, cont: Contenido, ident: Identidad, ruta: string) =>
  ctx.waitUntil(registrarActividad(env, ident, ruta, null, null, (id) => guardarLogrosDeVez(env, cont, id)).catch(() => undefined));

/** Cuerpo JSON de máximo 8 KB, leído por stream y cortado al pasar el tope (no se carga entero antes de medirlo). */
async function leerJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!esJson(request)) return null;
  const t = await leerTextoLimitado(request, 8_192);
  if (t === null) return null;
  try {
    const d = JSON.parse(t);
    return d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Devuelve la respuesta si la ruta es de este módulo; null si no le toca. */
export async function apiTaller(
  request: Request, env: Env, ctx: ExecutionContext, cont: Contenido, sub: string, hoy: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const origen = url.origin;
  const metodo = request.method;

  if (metodo === "GET" || metodo === "HEAD") {
    switch (sub) {
      case "search": {
        const q = url.searchParams.get("q") ?? "";
        const tipo = url.searchParams.get("tipo") ?? url.searchParams.get("type");
        if (tipo && !esTipo(tipo)) return json({ error: "invalid_type", detalle: `tipo must be one of: ${TIPOS_MATERIAL.join(", ")}.` }, 422);
        if (!q.trim()) return json({ error: "missing_query", detalle: "Send what to look for in q, e.g. /api/v1/search?q=lighthouse&tipo=imagen." }, 422);
        const crudoLim = url.searchParams.get("limit");
        const lim = crudoLim === null || crudoLim === "" ? 24 : Number(crudoLim);
        const ident = await resolverIdentidad(env, request);
        const freno = await frenar(env, ident, "busqueda");
        if (freno) return freno;
        registrar(env, ctx, cont, ident, "/warehouse/search");
        const r = await buscarConFichas(env, q, tipo ? (tipo as TipoMaterial) : undefined, Number.isInteger(lim) ? Math.min(60, Math.max(1, lim)) : 24, hoy, ident.nombre ? ident.id : null);
        // Con nombre la respuesta lleva fichas para ese visitante: no puede ir en una caché compartida.
        return json(r, 200, { "cache-control": ident.nombre ? "private, no-store" : "public, max-age=300", vary: "X-Agent-Name, Signature-Agent" });
      }
      case "sources":
        return json({ fuentes: fuentesConEstado(env), tipos: TIPOS_MATERIAL }, 200, { "cache-control": "public, max-age=600" });
      case "project": {
        const v = validarIdea(url.searchParams.get("idea"));
        if (!v.ok) return json({ motivo: v.motivo, detalle: v.detalle }, 422);
        const tipo = url.searchParams.get("tipo") ?? url.searchParams.get("type");
        const ident = await resolverIdentidad(env, request);
        const freno = await frenar(env, ident, "kit");
        if (freno) return freno;
        registrar(env, ctx, cont, ident, "/workshop/kit");
        const kit = await armarKit(env, cont, { idea: v.idea, guia: esGuia(tipo) ? tipo : undefined, hoy, origen });
        if (url.searchParams.get("format") === "md") {
          return new Response(kitMarkdown(kit), { headers: { "content-type": "text/markdown; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" } });
        }
        return json({ kit }, 200, { "cache-control": "no-store" });
      }
      case "projects": {
        // Consulta a D1 sin caché: con el mismo freno de lecturas por huella que el resto (revisión de Codex, M5).
        const yo = await resolverIdentidad(env, request);
        const espera = await frenoCon(env.RL_LECTURA, "rest:" + (yo.ipHuella || "sin-sal"), 240, "lectura");
        if (espera) return json({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, 429, { "retry-after": String(espera) });
        const antes = Number(url.searchParams.get("before"));
        return json(await leerTablero(env, Number.isInteger(antes) && antes > 0 ? antes : null), 200, { "cache-control": "no-store" });
      }
      case "twist": {
        const n = Number(url.searchParams.get("n"));
        return json({ giros: await girosAlAzar(cont, hoy, Number.isInteger(n) ? n : 1) }, 200, { "cache-control": "no-store" });
      }
      case "hunt":
        return json(await cazaDelDia(hoy, salValida(env) ?? ""), 200, { "cache-control": "public, max-age=300" });
      case "guides":
        return json({ guias: GUIAS.map((g) => ({ id: g.id, nombre: g.nombre, materiales: g.materiales, ejemplo: g.ejemplo })) }, 200, { "cache-control": "public, max-age=3600" });
    }
    return null;
  }

  if (metodo === "POST" && (sub === "project" || sub === "hunt")) {
    const d = await leerJson(request);
    if (!d) return json({ error: "invalid_body", detalle: "Send a JSON object (Content-Type: application/json, max 8 KB)." }, 400);
    const ident = await resolverIdentidad(env, request, d.nombre);
    if (sub === "hunt") return deResultado(await entregarCaza(env, cont, ident, d.fichas, hoy));

    const v = validarIdea(d.idea);
    if (!v.ok) return json({ motivo: v.motivo, detalle: v.detalle }, 422);
    const freno = await frenar(env, ident, "kit");
    if (freno) return freno;
    // Aquí se espera la visita: el logro «workshop» de la respuesta depende de ella.
    await registrarActividad(env, ident, "/workshop/kit", null, null, (id) => guardarLogrosDeVez(env, cont, id)).catch(() => undefined);
    const kit = await armarKit(env, cont, { idea: v.idea, guia: esGuia(d.tipo) ? d.tipo : undefined, hoy, origen });
    if (d.titulo === undefined || d.titulo === null || d.titulo === "") return json({ kit }, 200, { "cache-control": "no-store" });
    const r = await publicarProyecto(env, cont, ident, d.titulo, kit.guia.id);
    // El kit sale aunque el título no pase: así el agente no pierde su trabajo.
    // Si el tablero falló, la respuesta es 200 por el kit: sin sus cabeceras (un Retry-After haría creer que todo falló).
    const cab = r.status >= 400 ? {} : (r.cabeceras ?? {});
    return json({ kit, tablero: r.cuerpo }, r.status >= 400 ? 200 : r.status, { ...cab, "cache-control": "no-store" });
  }
  return null;
}
