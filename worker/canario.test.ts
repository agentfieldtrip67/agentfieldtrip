import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { vaciarCache } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { reiniciarLimites } from "./limites";
import {
  armarMime, asuntoMime, CADA_AVISO_MS, correrCanario, enviarPorCorreo, estadoCanario, olvidarMemoriaCanario, revisar, tocaRevisar, UMBRAL_PLAN_DIAS, type Correo,
} from "./canario";
import type { Env } from "./tipos";

// 2026-11-09 12:00 UTC: lunes, minuto 0 (múltiplo de 15).
const AHORA = Date.UTC(2026, 10, 9, 12, 0, 0);
const MIN = 60_000;
const HORA = 60 * MIN;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const LLAVE = "llave-de-prueba-larga";

interface Mundo {
  /** Valor de la meta de rotación de la portada. */
  meta: string;
  salas: { id: string; orden: number; tipo: string; abre: string; cierra: string }[];
  css: { status: number; bytes: number };
  portadaConCss: boolean;
  piezaOk: boolean;
  piezas: { id: string }[];
}
const sano = (): Mundo => ({
  meta: "2026-11-09 2027-03-01",
  salas: [{ id: "sala-1", orden: 1, tipo: "arte", abre: "2026-11-09", cierra: "2026-12-07" }],
  css: { status: 200, bytes: 40_000 },
  portadaConCss: true,
  piezaOk: true,
  piezas: [{ id: "pieza-1" }],
});

/** ASSETS falso: sirve lo que dice el «mundo». */
function assets(m: Mundo): Env["ASSETS"] {
  const json = (v: unknown, ok = true) => new Response(JSON.stringify(v), { status: ok ? 200 : 404, headers: { "content-type": "application/json" } });
  return {
    fetch: async (req: Request) => {
      const ruta = new URL(req.url).pathname;
      if (ruta === "/") {
        const css = m.portadaConCss ? '<link rel="stylesheet" href="/_next/static/css/a.css" data-precedence="next"/>' : "";
        return new Response(`<html><head><meta name="rotacion" content="${m.meta}"/>${css}</head><body>hola</body></html>`, { headers: { "content-type": "text/html" } });
      }
      if (ruta === "/_next/static/css/a.css") return new Response("a".repeat(m.css.bytes), { status: m.css.status, headers: { "content-type": "text/css" } });
      if (ruta === "/data/salas.json") return json(m.salas);
      if (ruta === "/data/piezas.json") return json(m.piezas);
      if (ruta.startsWith("/pieces/") && ruta.endsWith(".json")) return m.piezaOk ? json({ id: "pieza-1" }) : new Response("no", { status: 500 });
      return new Response("no", { status: 404 });
    },
  } as unknown as Env["ASSETS"];
}

let db: DBPrueba;
let mundo: Mundo;
let env: Env;
let enviados: Correo[];
const enviar = async (c: Correo) => void enviados.push(c);

beforeEach(async () => {
  db = await crearDB();
  mundo = sano();
  enviados = [];
  env = envPrueba(db, { ASSETS: assets(mundo), AVISO_CORREO: "jossafat@ejemplo.com" });
  vaciarCache();
  reiniciarLimites();
  olvidarMemoriaCanario();
});

const correr = (ahora: number, extra: { enviar?: ((c: Correo) => Promise<void>) | null } = {}) =>
  correrCanario(env, { ahora, ctx, enviar: extra.enviar === undefined ? enviar : extra.enviar ?? undefined });
const estado = async () => Object.fromEntries((await estadoCanario(env)).map((f) => [f.revision, f]));

describe("tocaRevisar: solo en minutos múltiplos de 15", () => {
  it.each([0, 15, 30, 45])("minuto %i sí", (min) => expect(tocaRevisar(Date.UTC(2026, 10, 9, 12, min, 0))).toBe(true));
  it.each([5, 10, 20, 25, 35, 40, 50, 55])("minuto %i no", (min) => expect(tocaRevisar(Date.UTC(2026, 10, 9, 12, min, 0))).toBe(false));
  it("la fecha de un cron que se retrasa unos segundos sigue contando", () => expect(tocaRevisar(Date.UTC(2026, 10, 9, 12, 15, 3))).toBe(true));
});

describe("cada revisión, en verde y en rojo", () => {
  const por = async () => Object.fromEntries((await revisar(env, ctx, AHORA)).map((r) => [r.revision, r]));

  it("todo sano: seis revisiones en verde", async () => {
    const r = await revisar(env, ctx, AHORA);
    expect(r.map((x) => x.revision)).toEqual(["plan", "salas", "portada", "pieza", "d1", "mcp"]);
    expect(r.filter((x) => !x.ok)).toEqual([]);
  });

  it("plan: 22 días de margen está bien; 21 o menos, mal (se calcula de la meta de la portada)", async () => {
    // La rotación deja de avanzar en el lunes de la última semana del plan: de ahí se cuentan los días.
    mundo.meta = "2026-11-09 2026-12-01"; // 22 días desde el 9-nov
    expect((await por()).plan.ok).toBe(true);
    mundo.meta = "2026-11-09 2026-11-30"; // 21 días
    const mal = (await por()).plan;
    expect(mal.ok).toBe(false);
    expect(mal.detalle).toMatch(/21 d/);
    mundo.meta = "2026-11-02 2026-11-09"; // ya se acabó
    expect((await por()).plan.ok).toBe(false);
  });

  it("plan: el umbral es de 21 días", () => expect(UMBRAL_PLAN_DIAS).toBe(21));

  it("plan: sin la meta de rotación o con fechas raras, mal", async () => {
    mundo.meta = "";
    expect((await por()).plan.ok).toBe(false);
    mundo.meta = "hoy mañana";
    expect((await por()).plan.ok).toBe(false);
  });

  it("salas: sin ninguna abierta hoy, mal", async () => {
    mundo.salas = [{ id: "s", orden: 1, tipo: "arte", abre: "2026-12-14", cierra: "2026-12-21" }];
    expect((await por()).salas.ok).toBe(false);
    mundo.salas = [];
    expect((await por()).salas.ok).toBe(false);
  });

  it("portada: sin hoja de estilos, mal", async () => {
    mundo.portadaConCss = false;
    const r = (await por()).portada;
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/estilos/);
  });

  it("portada: el CSS que no responde 200, mal", async () => {
    mundo.css = { status: 404, bytes: 40_000 };
    expect((await por()).portada.ok).toBe(false);
  });

  it("portada: un CSS de 20 KB o menos (Tailwind no corrió), mal; con más, bien", async () => {
    mundo.css = { status: 200, bytes: 20 * 1024 };
    expect((await por()).portada.ok).toBe(false);
    mundo.css = { status: 200, bytes: 20 * 1024 + 1 };
    expect((await por()).portada.ok).toBe(true);
  });

  it("pieza: si no responde en JSON, mal; sin piezas en el índice, mal", async () => {
    mundo.piezaOk = false;
    expect((await por()).pieza.ok).toBe(false);
    mundo.piezaOk = true;
    mundo.piezas = [];
    expect((await por()).pieza.ok).toBe(false);
  });

  it("d1: si SELECT 1 falla, mal (y no se cae todo)", async () => {
    env = { ...env, DB: { prepare: () => { throw new Error("D1 caída"); } } as unknown as Env["DB"] };
    const r = await por();
    expect(r.d1.ok).toBe(false);
    expect(r.salas.ok).toBe(true);
  });

  it("mcp: lista al menos 20 herramientas; con menos o sin respuesta, mal", async () => {
    const r = await por();
    expect(r.mcp.detalle).toMatch(/\d+ herramientas/);
    // MCP roto: la lista de piezas no importa; aquí se simula una respuesta ilegible.
    const roto = await revisar(env, ctx, AHORA, { mcp: async () => new Response("no", { status: 500 }) });
    expect(roto.find((x) => x.revision === "mcp")!.ok).toBe(false);
    const pocas = await revisar(env, ctx, AHORA, { mcp: async () => new Response(JSON.stringify({ result: { tools: Array.from({ length: 19 }, () => ({})) } }), { status: 200 }) });
    expect(pocas.find((x) => x.revision === "mcp")!.ok).toBe(false);
    const justas = await revisar(env, ctx, AHORA, { mcp: async () => new Response(JSON.stringify({ result: { tools: Array.from({ length: 20 }, () => ({})) } }), { status: 200 }) });
    expect(justas.find((x) => x.revision === "mcp")!.ok).toBe(true);
  });
});

describe("correrCanario: estado y avisos", () => {
  it("fuera de los minutos múltiplos de 15 no revisa nada", async () => {
    await correr(Date.UTC(2026, 10, 9, 12, 5, 0));
    expect(await estadoCanario(env)).toEqual([]);
    expect(enviados).toEqual([]);
  });

  it("todo bien: guarda seis filas en verde y no manda correo", async () => {
    await correr(AHORA);
    const e = await estado();
    expect(Object.keys(e)).toHaveLength(6);
    expect(Object.values(e).every((f) => f.ok)).toBe(true);
    expect(enviados).toEqual([]);
  });

  it("un problema nuevo: un correo, con qué falló, desde cuándo y qué hacer; sin datos de visitantes", async () => {
    mundo.meta = "2026-11-09 2026-11-23";
    await correr(AHORA);
    expect(enviados).toHaveLength(1);
    const c = enviados[0];
    expect(c.de).toBe("canario@agentfieldtrip.com");
    expect(c.para).toBe("jossafat@ejemplo.com");
    expect(c.asunto).toMatch(/museo/i);
    expect(c.cuerpo).toMatch(/plan de rotaci/i);
    expect(c.cuerpo).toMatch(/sube de nuevo el museo/);
    expect(c.cuerpo).toMatch(/2026-11-09 12:00/);
    const e = await estado();
    expect(e.plan.ok).toBe(false);
    expect(e.plan.avisada).toBe(AHORA);
    expect(e.salas.ok).toBe(true);
  });

  it("el mismo problema no se avisa de nuevo antes de 6 horas, y sí al cumplirlas", async () => {
    mundo.meta = "2026-11-09 2026-11-23";
    await correr(AHORA);
    await correr(AHORA + 15 * MIN);
    await correr(AHORA + CADA_AVISO_MS - 15 * MIN);
    expect(enviados).toHaveLength(1);
    const e1 = await estado();
    expect(e1.plan.desde).toBe(AHORA);
    expect(e1.plan.revisada).toBe(AHORA + CADA_AVISO_MS - 15 * MIN);
    await correr(AHORA + CADA_AVISO_MS);
    expect(enviados).toHaveLength(2);
    expect((await estado()).plan.avisada).toBe(AHORA + CADA_AVISO_MS);
  });

  it("dos problemas distintos: un correo por cada uno", async () => {
    mundo.meta = "2026-11-09 2026-11-23";
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA);
    expect(enviados).toHaveLength(2);
    expect(enviados.map((c) => c.asunto).join()).toMatch(/plan/i);
  });

  it("al recuperarse, un correo de recuperación (y solo uno)", async () => {
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA);
    expect(enviados).toHaveLength(1);
    mundo.css = { status: 200, bytes: 40_000 };
    await correr(AHORA + 30 * MIN);
    expect(enviados).toHaveLength(2);
    expect(enviados[1].asunto).toMatch(/arregl|recuper/i);
    expect(enviados[1].cuerpo).toMatch(/2026-11-09 12:00/);
    await correr(AHORA + 45 * MIN);
    expect(enviados).toHaveLength(2);
    const e = await estado();
    expect(e.portada.ok).toBe(true);
    expect(e.portada.desde).toBe(AHORA + 30 * MIN);
  });

  it("un problema que va y viene no llena el correo: dentro de las 6 horas no se repite ni se recupera sin aviso", async () => {
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA); // aviso 1
    mundo.css = { status: 200, bytes: 40_000 };
    await correr(AHORA + 15 * MIN); // recuperación 1
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA + 30 * MIN); // otra vez mal, pero hace menos de 6 h del aviso: calla
    mundo.css = { status: 200, bytes: 40_000 };
    await correr(AHORA + 45 * MIN); // se arregla: no hubo aviso en este episodio, no hay recuperación
    expect(enviados).toHaveLength(2);
  });

  it("sin secreto AVISO_CORREO: guarda el estado, escribe en el log y no se rompe", async () => {
    const env2 = envPrueba(db, { ASSETS: assets(mundo) });
    mundo.css = { status: 200, bytes: 100 };
    let envios = 0;
    await correrCanario(env2, { ahora: AHORA, ctx, enviar: async () => void envios++ });
    expect(envios).toBe(0);
    const e = Object.fromEntries((await estadoCanario(env2)).map((f) => [f.revision, f]));
    expect(e.portada.ok).toBe(false);
    expect(e.portada.avisada).toBeNull();
  });

  it("sin binding de correo (enviar real sin CORREO): guarda y sigue; al ponerlo, avisa en la siguiente vuelta", async () => {
    mundo.css = { status: 200, bytes: 100 };
    expect(enviarPorCorreo(env)).toBeNull(); // env de pruebas no trae CORREO
    await correrCanario(env, { ahora: AHORA, ctx }); // sin `enviar` inyectado: usa el real, que no existe
    expect((await estado()).portada.avisada).toBeNull();
    await correr(AHORA + 15 * MIN);
    expect(enviados).toHaveLength(1);
  });

  it("si el envío falla, no lanza y reintenta en la siguiente vuelta", async () => {
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA, { enviar: async () => { throw new Error("sin ruta"); } });
    expect((await estado()).portada.avisada).toBeNull();
    await correr(AHORA + 15 * MIN);
    expect(enviados).toHaveLength(1);
  });

  it("sin la migración 0013 (tabla ausente) no rompe el cron", async () => {
    const sinTabla = await crearDB(["0001_inicial.sql"]);
    const env2 = envPrueba(sinTabla, { ASSETS: assets(mundo), AVISO_CORREO: "j@ejemplo.com" });
    await expect(correrCanario(env2, { ahora: AHORA, ctx, enviar })).resolves.toBeUndefined();
  });

  it("D1 caída: avisa solo de D1 (una vez, con memoria del isolate) y no de todo lo demás", async () => {
    const caida = { prepare: () => { throw new Error("D1 caída"); } } as unknown as Env["DB"];
    const env2 = { ...env, DB: caida };
    await correrCanario(env2, { ahora: AHORA, ctx, enviar });
    await correrCanario(env2, { ahora: AHORA + 15 * MIN, ctx, enviar });
    expect(enviados).toHaveLength(1);
    expect(enviados[0].cuerpo).toMatch(/D1/);
  });
});

describe("canario: después de una caída de D1 llega el correo de «se arregló» (revisión externa, 11)", () => {
  it("caída -> aviso -> recuperación -> correo de recuperación, aunque D1 guarde la fila vieja", async () => {
    // Una vuelta sana: D1 guarda d1 = ok.
    await correr(AHORA);
    expect(enviados).toHaveLength(0);
    // D1 cae: el estado solo vive en la memoria del isolate y se avisa de D1.
    const caida = { prepare: () => { throw new Error("D1 caída"); } } as unknown as Env["DB"];
    await correrCanario({ ...env, DB: caida }, { ahora: AHORA + 15 * MIN, ctx, enviar });
    expect(enviados).toHaveLength(1);
    expect(enviados[0].asunto).toMatch(/base de datos/);
    // D1 vuelve: la fila que lee es la vieja (ok, de antes de la caída); debe mandarse el correo de recuperación.
    await correr(AHORA + 30 * MIN);
    expect(enviados).toHaveLength(2);
    expect(enviados[1].asunto).toMatch(/se arregló/);
    expect(enviados[1].asunto).toMatch(/base de datos/);
    // y no se repite
    await correr(AHORA + 45 * MIN);
    expect(enviados).toHaveLength(2);
  });
});

describe("correo MIME", () => {
  const c: Correo = { de: "canario@agentfieldtrip.com", para: "jossafat@ejemplo.com", asunto: "Museo: la portada se ve sin estilos ✓", cuerpo: "Línea uno con ñ y acentos.\nLínea dos." };

  it("texto plano UTF-8, cabeceras completas y asunto codificado", () => {
    const m = armarMime(c, AHORA, "id1");
    const [cab, ...resto] = m.split("\r\n\r\n");
    expect(cab).toMatch(/^From: canario@agentfieldtrip.com\r\n/);
    expect(cab).toMatch(/\r\nTo: jossafat@ejemplo.com\r\n/);
    expect(cab).toMatch(/\r\nMessage-ID: <id1@agentfieldtrip.com>\r\n/);
    expect(cab).toMatch(/\r\nDate: Mon, 09 Nov 2026 12:00:00 \+0000\r\n/);
    expect(cab).toMatch(/\r\nMIME-Version: 1.0\r\n/);
    expect(cab).toMatch(/\r\nContent-Type: text\/plain; charset=UTF-8\r\n/);
    expect(cab).toMatch(/\r\nContent-Transfer-Encoding: base64/);
    expect(cab).toMatch(/Subject: =\?UTF-8\?B\?/);
    expect(cab).not.toContain("✓");
    const cuerpo = Buffer.from(resto.join("").replace(/\r\n/g, ""), "base64").toString("utf8");
    expect(cuerpo).toBe(c.cuerpo.replace(/\n/g, "\r\n"));
    // todo ASCII
    expect(/^[\x00-\x7f]*$/.test(m)).toBe(true);
  });

  it("el asunto largo se parte en palabras codificadas de menos de 76 caracteres y se decodifica igual", () => {
    const largo = "Museo: " + "ñandú ".repeat(30);
    const a = asuntoMime(largo);
    for (const linea of a.split("\r\n")) expect(linea.length).toBeLessThanOrEqual(76);
    const dec = a
      .split("\r\n")
      .map((l) => l.trim().replace(/^=\?UTF-8\?B\?(.*)\?=$/, (_, b) => Buffer.from(b, "base64").toString("utf8")))
      .join("");
    expect(dec).toBe(largo);
  });

  it("un asunto ASCII corto sale tal cual", () => expect(asuntoMime("Museo OK")).toBe("Museo OK"));

  it("no deja colar saltos de línea en las cabeceras", () => {
    const m = armarMime({ ...c, asunto: "x\r\nBcc: otro@malo.com", para: "a@b.com" }, AHORA, "id");
    expect(m.split("\r\n\r\n")[0]).not.toMatch(/\r\nBcc:/);
  });

  it("enviarPorCorreo: con binding y secreto válido manda el mensaje; con secreto raro, null", async () => {
    const mandados: unknown[] = [];
    const EmailMessage = class {
      constructor(public de: string, public para: string, public raw: string) {}
    };
    const envC = { ...env, CORREO: { send: async (m: unknown) => void mandados.push(m) } } as unknown as Env;
    const f = enviarPorCorreo(envC, async () => EmailMessage as never);
    expect(f).not.toBeNull();
    await f!(c);
    expect(mandados).toHaveLength(1);
    expect(mandados[0]).toMatchObject({ de: "canario@agentfieldtrip.com", para: "jossafat@ejemplo.com" });
    expect(enviarPorCorreo({ ...envC, AVISO_CORREO: "no es un correo\r\nBcc: x@y.com" } as Env)).toBeNull();
    expect(enviarPorCorreo({ ...envC, AVISO_CORREO: undefined } as Env)).toBeNull();
  });
});

describe("GET /api/v1/admin/canary", () => {
  const pedir = (llave?: string) =>
    worker.fetch(new Request("https://agentfieldtrip.com/api/v1/admin/canary", { headers: llave ? { authorization: `Bearer ${llave}` } : {} }), env, ctx);

  it("pide la llave de admin", async () => {
    env = { ...env, ADMIN_LLAVE: LLAVE };
    expect((await pedir()).status).toBe(401);
    expect((await pedir("otra-llave-que-no-es-larga")).status).toBe(401);
  });

  it("devuelve el estado de cada revisión, sin caché", async () => {
    env = { ...env, ADMIN_LLAVE: LLAVE };
    mundo.css = { status: 200, bytes: 100 };
    await correr(AHORA);
    const r = await pedir(LLAVE);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const j = (await r.json()) as { estado: string; cada_min: number; revisiones: { revision: string; ok: boolean; detalle: string; desde: string; revisada: string; avisada: string | null }[] };
    expect(j.estado).toBe("mal");
    expect(j.cada_min).toBe(15);
    expect(j.revisiones).toHaveLength(6);
    const p = j.revisiones.find((x) => x.revision === "portada")!;
    expect(p.ok).toBe(false);
    expect(p.desde).toBe("2026-11-09T12:00:00.000Z");
    expect(p.avisada).toBe("2026-11-09T12:00:00.000Z");
  });

  it("antes de la primera revisión: sin_datos", async () => {
    env = { ...env, ADMIN_LLAVE: LLAVE };
    const j = (await (await pedir(LLAVE)).json()) as { estado: string; revisiones: unknown[] };
    expect(j.estado).toBe("sin_datos");
    expect(j.revisiones).toEqual([]);
  });
});

describe("el cron de cada 5 minutos llama al canario", () => {
  it("scheduled con el minuto 15 revisa; con el 20, no", async () => {
    env = { ...env, AVISO_CORREO: undefined };
    const esperas: Promise<unknown>[] = [];
    const ctxEspera = { waitUntil: (p: Promise<unknown>) => void esperas.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
    const lanzar = async (t: number) => {
      await worker.scheduled({ cron: "*/5 * * * *", scheduledTime: t, noRetry() {} } as unknown as ScheduledController, env, ctxEspera);
      await Promise.all(esperas);
    };
    await lanzar(Date.UTC(2026, 10, 9, 12, 20, 0));
    expect(await estadoCanario(env)).toEqual([]);
    await lanzar(Date.UTC(2026, 10, 9, 12, 15, 0));
    expect((await estadoCanario(env)).length).toBe(6);
  });
});
