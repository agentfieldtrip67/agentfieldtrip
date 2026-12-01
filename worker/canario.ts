/**
 * Canario (9-nov-2026, revisión de Fable): el museo lo vigila una sola persona, así que él mismo se revisa cada 15
 * minutos y avisa por correo si algo se rompe. Todo es interno: sin salir a internet (usa ASSETS, la D1 y el MCP del
 * propio Worker). Corre dentro del cron de cada 5 minutos, solo en los minutos múltiplos de 15.
 *
 * Revisiones: plan de rotación (días que le quedan), salas abiertas hoy, portada con su CSS, una pieza en JSON, D1,
 * lista de herramientas del MCP.
 *
 * El estado vive en D1 (tabla canario_estado, migración 0013). Correo: binding `send_email` de Email Routing (CORREO)
 * desde canario@agentfieldtrip.com al secreto AVISO_CORREO (nunca en el repo). Un correo por problema cada 6 horas como
 * máximo y uno al recuperarse. Sin binding o sin secreto, solo guarda y escribe en el log. Nada de esto lanza.
 * El correo nunca lleva datos de visitantes: solo lo que escribe este archivo (cifras y rutas propias).
 */
import { Contenido } from "./contenido";
import { manejarMcp } from "./mcp";
import { diasDelPlan, rotarHtml } from "./rotacion";
import { abiertasEn, hoyUTC, type Sala } from "./salas";
import type { Env } from "./tipos";

export const MINUTOS_CANARIO = 15;
/** Días que le quedan al plan de rotación a partir de los cuales ya es problema. */
export const UMBRAL_PLAN_DIAS = 21;
export const CADA_AVISO_MS = 6 * 60 * 60 * 1000;
/** El CSS de la portada pesa bastante más: si baja de aquí, Tailwind no corrió (CLAUDE.md). */
export const CSS_MIN_BYTES = 20 * 1024;
export const MCP_MIN_HERRAMIENTAS = 20;
export const REMITENTE = "canario@agentfieldtrip.com";

export const ORDEN = ["plan", "salas", "portada", "pieza", "d1", "mcp"] as const;
export type IdRevision = (typeof ORDEN)[number];

export interface ResultadoRevision {
  revision: IdRevision;
  ok: boolean;
  detalle: string;
}
export interface Correo {
  de: string;
  para: string;
  asunto: string;
  cuerpo: string;
}
export type Enviar = (c: Correo) => Promise<void>;

export interface FilaCanario {
  revision: string;
  ok: boolean;
  detalle: string;
  desde: number;
  revisada: number;
  avisada: number | null;
}

/** Cada 15 minutos: el cron de 5 cae en :00, :05, :10…; tolera unos segundos de retraso. */
export const tocaRevisar = (ahora: number) => new Date(ahora).getUTCMinutes() % MINUTOS_CANARIO === 0;

const TEXTOS: Record<IdRevision, { titulo: string; hacer: string }> = {
  plan: { titulo: "el plan de rotación de salas de la portada se acaba", hacer: "dile a Claude: sube de nuevo el museo (no hace falta contenido nuevo)." },
  salas: { titulo: "no hay ninguna sala abierta hoy", hacer: "dile a Claude: revisa las fechas de las salas del museo; la portada puede estar vacía." },
  portada: { titulo: "la portada se ve mal (sin hoja de estilos o con un CSS vacío)", hacer: "dile a Claude: la portada del museo salió sin estilos; hay que subir de nuevo la versión anterior o arreglarla." },
  pieza: { titulo: "una pieza no responde en JSON", hacer: "dile a Claude: las piezas del museo no responden; revisa la última publicación." },
  d1: { titulo: "la base de datos (D1) no responde", hacer: "dile a Claude: la base D1 del museo no responde; revisa el estado de Cloudflare." },
  mcp: { titulo: "el MCP no lista sus herramientas", hacer: "dile a Claude: el MCP del museo no lista sus herramientas; revisa la última publicación." },
};

/** Una revisión que falla no tumba a las demás: se vuelve un «mal» con una frase corta. */
async function intentar(revision: IdRevision, f: () => Promise<{ ok: boolean; detalle: string }>): Promise<ResultadoRevision> {
  try {
    return { revision, ...(await f()) };
  } catch (e) {
    return { revision, ok: false, detalle: `no se pudo revisar (${e instanceof Error ? e.name : "error"})` };
  }
}

const HREF_CSS = /<link\b[^>]*>/gi;
/** Direcciones de las hojas de estilo que enlaza un HTML. */
function hojasDeEstilo(html: string): string[] {
  const salida: string[] = [];
  for (const etiqueta of html.match(HREF_CSS) ?? []) {
    if (!/\brel=["']?stylesheet/i.test(etiqueta)) continue;
    const href = etiqueta.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) salida.push(href.replace(/&amp;/g, "&"));
  }
  return salida;
}

export interface Sustitutos {
  /** Para pruebas: la respuesta de tools/list del MCP. */
  mcp?: () => Promise<Response>;
}

/** Corre las siete revisiones. Sin salir a internet. */
export async function revisar(env: Env, ctx: ExecutionContext, ahora: number, sustitutos: Sustitutos = {}): Promise<ResultadoRevision[]> {
  const hoy = hoyUTC(ahora);
  const raiz = "https://assets.local";
  const leerAsset = (ruta: string) => env.ASSETS.fetch(new Request(raiz + ruta));
  let portada: Promise<{ crudo: string; rotado: string; status: number }> | null = null;
  const verPortada = () =>
    (portada ??= (async () => {
      const r = await leerAsset("/");
      const crudo = r.ok ? await r.clone().text() : "";
      const rotado = r.ok ? await rotarHtml(r, hoy).text() : "";
      return { crudo, rotado, status: r.status };
    })());

  const plan = intentar("plan", async () => {
    const p = await verPortada();
    const meta = p.crudo.match(/<meta\b[^>]*\bname=["']rotacion["'][^>]*>/i)?.[0].match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? null;
    const dias = diasDelPlan(meta, hoy);
    if (dias === null) return { ok: false, detalle: "la portada no trae la fecha de fin del plan de rotación (meta «rotacion»)" };
    if (dias <= 0) return { ok: false, detalle: "el plan de rotación ya se acabó: la portada muestra siempre la última semana" };
    if (dias <= UMBRAL_PLAN_DIAS) return { ok: false, detalle: `quedan ${dias} días del plan de rotación (el aviso salta a los ${UMBRAL_PLAN_DIAS})` };
    return { ok: true, detalle: `quedan ${dias} días del plan de rotación` };
  });

  const salas = intentar("salas", async () => {
    const r = await leerAsset("/data/salas.json");
    const lista = r.ok ? ((await r.json()) as Sala[]) : [];
    const n = Array.isArray(lista) ? abiertasEn(lista, hoy).length : 0;
    return n > 0 ? { ok: true, detalle: `${n} salas abiertas hoy` } : { ok: false, detalle: "ninguna sala abierta hoy (o no se pudo leer la lista de salas)" };
  });

  const css = intentar("portada", async () => {
    const p = await verPortada();
    if (p.status !== 200) return { ok: false, detalle: `la portada responde ${p.status}` };
    const hojas = hojasDeEstilo(p.rotado);
    if (hojas.length === 0) return { ok: false, detalle: "la portada no enlaza ninguna hoja de estilos" };
    let bytes = 0;
    for (const href of hojas) {
      const ruta = new URL(href, raiz + "/");
      const r = await leerAsset(ruta.pathname + ruta.search);
      if (r.status !== 200) return { ok: false, detalle: `la hoja de estilos ${ruta.pathname} responde ${r.status}` };
      bytes += (await r.arrayBuffer()).byteLength;
    }
    const kb = Math.round(bytes / 1024);
    return bytes > CSS_MIN_BYTES ? { ok: true, detalle: `la portada trae ${hojas.length} hoja(s) de estilos, ${kb} KB` } : { ok: false, detalle: `el CSS de la portada pesa solo ${kb} KB (menos de 20 KB: Tailwind no corrió)` };
  });

  const pieza = intentar("pieza", async () => {
    const r = await leerAsset("/data/piezas.json");
    const lista = r.ok ? ((await r.json()) as { id?: string }[]) : [];
    const id = Array.isArray(lista) ? lista.find((x) => typeof x?.id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(x.id))?.id : undefined;
    if (!id) return { ok: false, detalle: "el índice de piezas está vacío o no se pudo leer" };
    const p = await leerAsset(`/pieces/${id}.json`);
    if (p.status !== 200) return { ok: false, detalle: `la pieza ${id} responde ${p.status}` };
    await p.json();
    return { ok: true, detalle: `la pieza ${id} responde en JSON` };
  });

  const d1 = intentar("d1", async () => {
    const f = await env.DB.prepare("SELECT 1 AS uno").first<{ uno: number }>();
    return f?.uno === 1 ? { ok: true, detalle: "D1 responde" } : { ok: false, detalle: "D1 contestó algo raro a SELECT 1" };
  });

  const mcp = intentar("mcp", async () => {
    const r = sustitutos.mcp
      ? await sustitutos.mcp()
      : await manejarMcp(
          new Request("https://agentfieldtrip.com/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }),
          env,
          ctx,
          new Contenido(env),
        );
    if (r.status !== 200) return { ok: false, detalle: `el MCP responde ${r.status} a tools/list` };
    const n = ((await r.json()) as { result?: { tools?: unknown[] } }).result?.tools?.length ?? 0;
    return n >= MCP_MIN_HERRAMIENTAS ? { ok: true, detalle: `el MCP lista ${n} herramientas` } : { ok: false, detalle: `el MCP lista solo ${n} herramientas (deberían ser ${MCP_MIN_HERRAMIENTAS} o más)` };
  });

  const [rPlan, rSalas, rCss, rPieza, rD1, rMcp] = await Promise.all([plan, salas, css, pieza, d1, mcp]);
  const resultados = [rPlan, rSalas, rCss, rPieza, rD1, rMcp];
  return resultados;
}

// ───── Estado en D1

interface Previo {
  ok: boolean;
  desde: number;
  avisada: number | null;
  /** Cuándo se vio por última vez (para elegir el dato más reciente entre memoria y D1). */
  revisada: number;
}
/** Respaldo si D1 no contesta: lo que este isolate vio la última vez (así una D1 caída no manda un correo cada 15 min). */
const memoria = new Map<string, Previo>();
export const olvidarMemoriaCanario = () => memoria.clear();

/** Cómo salió cada revisión la vez pasada; null si la tabla no se puede leer (D1 caída o sin la migración 0013). */
async function leerPrevios(env: Env): Promise<Map<string, Previo> | null> {
  try {
    const { results } = await env.DB.prepare("SELECT revision, ok, desde, avisada, revisada FROM canario_estado").all<{ revision: string; ok: number; desde: number; avisada: number | null; revisada: number }>();
    return new Map(results.map((f) => [f.revision, { ok: f.ok === 1, desde: f.desde, avisada: f.avisada, revisada: f.revisada }]));
  } catch {
    return null;
  }
}

/** Lo que lee el panel y la ruta de admin: una fila por revisión, en el orden de siempre. */
export async function estadoCanario(env: Pick<Env, "DB">): Promise<FilaCanario[]> {
  try {
    const { results } = await env.DB.prepare("SELECT revision, ok, detalle, desde, revisada, avisada FROM canario_estado").all<{
      revision: string; ok: number; detalle: string; desde: number; revisada: number; avisada: number | null;
    }>();
    return results
      .map((f) => ({ ...f, ok: f.ok === 1 }))
      .sort((a, b) => ORDEN.indexOf(a.revision as IdRevision) - ORDEN.indexOf(b.revision as IdRevision));
  } catch {
    return [];
  }
}

// ───── Correo

const fechaLegible = (ms: number) => {
  const utc = new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  try {
    const pac = new Date(ms).toLocaleString("sv-SE", { timeZone: "America/Tijuana" }).slice(0, 16);
    return `${utc} UTC (${pac} hora del Pacífico)`;
  } catch {
    return `${utc} UTC`;
  }
};

function correoProblema(r: ResultadoRevision, desde: number, para: string): Correo {
  const t = TEXTOS[r.revision];
  return {
    de: REMITENTE,
    para,
    asunto: `Museo: ${t.titulo}`,
    cuerpo:
      `El canario de agentfieldtrip.com encontró un problema.\n\n` +
      `Qué falló: ${t.titulo}.\n` +
      `Detalle: ${r.detalle}.\n` +
      `Desde: ${fechaLegible(desde)}.\n\n` +
      `Qué hacer: ${t.hacer}\n\n` +
      `Este aviso se repite como máximo cada 6 horas mientras siga el problema. Cuando se arregle, llega otro.\n`,
  };
}

function correoRecuperacion(r: ResultadoRevision, desde: number, ahora: number, para: string): Correo {
  const t = TEXTOS[r.revision];
  return {
    de: REMITENTE,
    para,
    asunto: `Museo: se arregló (${t.titulo})`,
    cuerpo:
      `El canario de agentfieldtrip.com ya no ve el problema.\n\n` +
      `Se arregló: ${t.titulo}.\n` +
      `Estuvo mal desde ${fechaLegible(desde)} hasta ${fechaLegible(ahora)}.\n` +
      `Ahora: ${r.detalle}.\n\n` +
      `No tienes que hacer nada.\n`,
  };
}

/** Correo válido y sin saltos de línea (el valor va a una cabecera). */
const DIRECCION = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const direccionValida = (v: string | undefined) => (v && DIRECCION.test(v.trim()) ? v.trim() : null);

const octetos = (s: string) => new TextEncoder().encode(s).length;
/** Base64 del texto en UTF-8 (sin Buffer: el Worker no trae nodejs_compat). */
const base64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const sinSaltos = (s: string) => s.replace(/[\r\n]+/g, " ");

/** Asunto de una cabecera MIME: ASCII tal cual; si no, palabras codificadas «=?UTF-8?B?…?=» de menos de 76 caracteres. */
export function asuntoMime(asunto: string): string {
  const limpio = sinSaltos(asunto);
  if (/^[\x20-\x7e]*$/.test(limpio)) return limpio;
  const trozos: string[] = [];
  let actual = "";
  for (const c of limpio) {
    if (octetos(actual + c) > 45) {
      trozos.push(actual);
      actual = "";
    }
    actual += c;
  }
  if (actual) trozos.push(actual);
  return trozos.map((t) => `=?UTF-8?B?${base64(t)}?=`).join("\r\n ");
}

/** Mensaje MIME de texto plano, UTF-8 en base64, armado a mano. */
export function armarMime(c: Correo, ahora: number, idMensaje: string): string {
  const cuerpo = base64(c.cuerpo.replace(/\r?\n/g, "\r\n")).replace(/(.{76})/g, "$1\r\n");
  return [
    `From: ${sinSaltos(c.de)}`,
    `To: ${sinSaltos(c.para)}`,
    `Subject: ${asuntoMime(c.asunto)}`,
    `Date: ${new Date(ahora).toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${idMensaje.replace(/[^A-Za-z0-9._-]/g, "")}@agentfieldtrip.com>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    cuerpo,
  ].join("\r\n");
}

type ClaseEmail = new (de: string, para: string, raw: string) => unknown;
/**
 * Envío real por el binding `send_email` (Email Routing). null si no hay binding. El módulo `cloudflare:email` solo existe
 * dentro de Workers (no en vitest), por eso se carga al enviar y se puede sustituir.
 */
export function enviarPorCorreo(env: Env, cargar: () => Promise<ClaseEmail> = async () => (await import("cloudflare:email")).EmailMessage as unknown as ClaseEmail): Enviar | null {
  const correo = env.CORREO;
  if (!correo || !direccionValida(env.AVISO_CORREO)) return null;
  return async (c) => {
    const Mensaje = await cargar();
    await correo.send(new Mensaje(c.de, c.para, armarMime(c, Date.now(), crypto.randomUUID())));
  };
}

// ───── Cron

export interface OpcionesCanario {
  ahora?: number;
  ctx: ExecutionContext;
  /** Para pruebas: sustituye el envío real. Igual exige que haya secreto AVISO_CORREO. */
  enviar?: Enviar;
}

/** Revisa, guarda el estado y avisa por correo. Solo trabaja en minutos múltiplos de 15. Nunca lanza. */
export async function correrCanario(env: Env, { ahora = Date.now(), ctx, enviar }: OpcionesCanario): Promise<void> {
  if (!tocaRevisar(ahora)) return;
  try {
    const resultados = await revisar(env, ctx, ahora);
    const previos = await leerPrevios(env);
    const para = direccionValida(env.AVISO_CORREO);
    const mandar = para ? (enviar ?? enviarPorCorreo(env)) : null;

    for (const r of resultados) {
      // El dato más reciente entre D1 y la memoria del isolate: tras una caída de D1, la fila de D1 es de ANTES de la
      // caída y la memoria sabe más (si no, nunca llegaría el correo de «se arregló»).
      const deD1 = previos?.get(r.revision) ?? null;
      const deMemoria = memoria.get(r.revision) ?? null;
      const prev = deD1 && deMemoria ? (deMemoria.revisada > deD1.revisada ? deMemoria : deD1) : (deD1 ?? deMemoria);
      const desde = prev && prev.ok === r.ok ? prev.desde : ahora;
      let avisada = prev?.avisada ?? null;
      if (!r.ok) console.error(`canario: ${r.revision} mal: ${r.detalle}`);

      let correo: Correo | null = null;
      let esProblema = false;
      if (!r.ok) {
        if (avisada === null || ahora - avisada >= CADA_AVISO_MS) {
          correo = correoProblema(r, desde, para ?? "");
          esProblema = true;
        }
      } else if (prev && !prev.ok && prev.avisada !== null && prev.avisada >= prev.desde) {
        // Se avisó del problema en este episodio: se avisa de que ya pasó.
        correo = correoRecuperacion(r, prev.desde, ahora, para ?? "");
      }
      if (correo) {
        if (!mandar) {
          console.error(`canario: sin correo (falta el binding CORREO o el secreto AVISO_CORREO); ${r.revision} solo queda en el estado`);
        } else {
          try {
            await mandar(correo);
            if (esProblema) avisada = ahora;
          } catch (e) {
            console.error("canario: no se pudo mandar el correo", e instanceof Error ? e.message : e);
          }
        }
      }

      memoria.set(r.revision, { ok: r.ok, desde, avisada, revisada: ahora });
      try {
        await env.DB.prepare(
          "INSERT INTO canario_estado (revision, ok, detalle, desde, revisada, avisada) VALUES (?1, ?2, ?3, ?4, ?5, ?6) " +
            "ON CONFLICT(revision) DO UPDATE SET ok = ?2, detalle = ?3, desde = ?4, revisada = ?5, avisada = ?6",
        )
          .bind(r.revision, r.ok ? 1 : 0, r.detalle.slice(0, 300), desde, ahora, avisada)
          .run();
      } catch (e) {
        console.error("canario: no se pudo guardar el estado", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("canario: falló", e instanceof Error ? e.message : e);
  }
}
