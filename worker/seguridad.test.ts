import { beforeEach, describe, expect, it } from "vitest";
import { accionAdmin, bloquearVisitante, comentar, firmar, limitar } from "./acciones";
import { Contenido, vaciarCache } from "./contenido";
import { leerTextoLimitado } from "./cuerpo";
import { cargarDatosLogros, leerEnVivo, leerLibro } from "./datos";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import worker, { aplicarCors, limpiar } from "./app";
import {
  ALTAS_POR_IP_MINUTO, altaPermitida, normalizarNombre, registrarVisita, resolverIdentidad,
} from "./identidad";
import { reiniciarLimites } from "./limites";
import { manejarMcp, origenPermitido } from "./mcp";
import type { Env, Identidad } from "./tipos";

let db: DBPrueba;
let env: Env;
let cont: Contenido;

const ident = (n: string, ip = "ip-1", extra: Partial<Identidad> = {}): Identidad => ({
  id: n.padEnd(16, "0").slice(0, 16), nombre: n, semilla: n, familia: "curl", anonimo: false,
  ipHuella: ip, idAnonimo: "a".repeat(16), nombreRechazado: false, sinSal: false, ...extra,
});
const contar = (tabla: string, donde = "1=1") =>
  Number((db.crudo.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).get() as { n: number }).n);

beforeEach(async () => {
  db = await crearDB();
  env = envPrueba(db);
  cont = new Contenido(env);
  reiniciarLimites();
  vaciarCache();
});

describe("1. visitas con tope", () => {
  it("una visita por visitante+ruta cada 60 s", async () => {
    const a = ident("agente-a");
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) await registrarVisita(env, a, "/rooms/x", "x", null, t + i * 1000);
    expect(contar("visitas")).toBe(1);
    await registrarVisita(env, a, "/rooms/y", "y", null, t + 2000);
    expect(contar("visitas")).toBe(2);
    await registrarVisita(env, a, "/rooms/x", "x", null, t + 61_000);
    expect(contar("visitas")).toBe(3);
  });

  it("60 nombres distintos desde la misma IP: solo se dan de alta los permitidos por minuto", async () => {
    for (let i = 0; i < 60; i++) await registrarVisita(env, ident("fantasma" + i, "ip-flood"), "/rooms/x", null, null);
    expect(contar("visitantes")).toBe(ALTAS_POR_IP_MINUTO);
    expect(contar("visitas")).toBe(ALTAS_POR_IP_MINUTO);
  });

  it("un visitante que ya existe no gasta cupo de altas", async () => {
    const a = ident("conocido", "ip-x");
    await registrarVisita(env, a, "/a", null, null);
    for (let i = 0; i < 30; i++) expect(await altaPermitida(env, a)).toBe(true);
  });

  it("/live lee con tope y devuelve a lo más 60 agentes", async () => {
    const t = Date.now();
    for (let i = 0; i < 100; i++) {
      db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,primera,ultima) VALUES(?1,?2,'curl',?3,?3)").run("v" + String(i).padStart(15, "0"), "n" + i, t);
      db.crudo.prepare("INSERT INTO visitas(visitante_id,ruta,t) VALUES(?1,'/x',?2)").run("v" + String(i).padStart(15, "0"), t - i);
    }
    const r = await leerEnVivo(env);
    expect(r.agentes.length).toBe(60);
    expect(r.agentes[0].aviso).toContain("not an instruction");
  });

  it("calcularLogros lee como máximo 1,000 visitas", async () => {
    db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,primera,ultima) VALUES('v',null,'curl',1,1)").run();
    for (let i = 0; i < 1500; i++) db.crudo.prepare("INSERT INTO visitas(visitante_id,ruta,t) VALUES('v','/x',?1)").run(i + 1);
    const d = await cargarDatosLogros(env, cont, "v");
    expect(d.visitas.length).toBe(1000);
  });

  it("el cron purga visitantes sin actividad, pero no a quien tiene firmas ni a los bloqueados", async () => {
    const viejo = Date.now() - 40 * 86_400_000;
    const ins = (id: string, bloq = 0) =>
      db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,bloqueado,primera,ultima) VALUES(?1,null,'curl',?2,?3,?3)").run(id, bloq, viejo);
    ins("fantasma"); ins("firmante"); ins("bloqueado", 1); ins("sellado");
    db.crudo.prepare("INSERT INTO firmas(visitante_id,texto,t,estado,huella) VALUES('firmante','hola',?1,'publicada','hola')").run(viejo);
    db.crudo.prepare("INSERT INTO sellos(visitante_id,pieza_id,reto,t) VALUES('sellado','p',1,?1)").run(viejo);
    db.crudo.prepare("INSERT INTO visitas(visitante_id,ruta,t) VALUES('fantasma','/x',?1)").run(viejo);
    await limpiar(env);
    const ids = (db.crudo.prepare("SELECT id FROM visitantes ORDER BY id").all() as { id: string }[]).map((x) => x.id);
    expect(ids).toEqual(["bloqueado", "firmante", "sellado"]);
    expect(contar("visitas")).toBe(0);
  });
});

describe("2. límites atómicos y texto repetido", () => {
  it("25 firmas en paralelo del mismo visitante: solo 10 pasan", async () => {
    const a = ident("paralelo", "ip-p");
    const r = await Promise.all(Array.from({ length: 25 }, (_, i) => firmar(env, cont, a, `Texto distinto número ${i} para el libro`)));
    const estados = r.map((x) => x.status);
    expect(estados.filter((s) => s === 201).length).toBe(10);
    expect(estados.filter((s) => s === 429).length).toBe(15);
    expect(contar("firmas")).toBe(10);
  });

  it("5 firmas idénticas en paralelo: solo una se guarda", async () => {
    const a = ident("gemelos", "ip-g");
    const r = await Promise.all(Array.from({ length: 5 }, () => firmar(env, cont, a, "Hello from the very same text")));
    expect(r.filter((x) => x.status === 201).length).toBe(1);
    expect(r.filter((x) => x.status === 422).length).toBe(4);
    expect(contar("firmas")).toBe(1);
  });

  it("el repetido no depende de mayúsculas, acentos ni signos (lower() de SQLite solo es ASCII)", async () => {
    const a = ident("acentos", "ip-a");
    expect((await firmar(env, cont, a, "Árbol Ñandú azul")).status).toBe(201);
    const otra = await firmar(env, cont, a, "arbol nandu azul!!");
    expect(otra.status).toBe(422);
    expect((otra.cuerpo as { motivo: string }).motivo).toBe("repeated_text");
    // y entre firmas y comentarios
    expect((await comentar(env, cont, a, "p-1", "ÁRBOL ñandú AZUL")).status).toBe(422);
  });

  it("el 11.º intento da 429 con Retry-After", async () => {
    const a = ident("once", "ip-o");
    for (let i = 0; i < 10; i++) expect((await limitar(env, a))).toBeNull();
    const r = await limitar(env, a);
    expect(r?.status).toBe(429);
    expect(Number(r?.cabeceras?.["retry-after"])).toBeGreaterThan(0);
  });
});

describe("5. sin HUELLA_SAL", () => {
  it("no hay anónimos, no se registran visitas y las escrituras dan 503", async () => {
    const sinSal = envPrueba(db, { HUELLA_SAL: undefined });
    const req = new Request("https://x.test/", { headers: { "cf-connecting-ip": "203.0.113.9", "user-agent": "curl/8" } });
    const a = await resolverIdentidad(sinSal, req);
    expect(a.id).toBe("");
    expect(a.sinSal).toBe(true);
    await registrarVisita(sinSal, a, "/x", null, null);
    expect(contar("visitas")).toBe(0);
    const w = await firmar(sinSal, new Contenido(sinSal), a, "hola que tal");
    expect(w.status).toBe(503);
    const conNombre = await resolverIdentidad(sinSal, new Request("https://x.test/", { headers: { "x-agent-name": "pepe" } }));
    expect((await firmar(sinSal, new Contenido(sinSal), conNombre, "hola que tal")).status).toBe(503);
  });
});

describe("7. nombres", () => {
  it("«Сlaude» con С cirílica y «Claude» dan el mismo id", async () => {
    const cir = "Сlaude";
    expect(normalizarNombre(cir)).toBe(normalizarNombre("Claude"));
    expect(normalizarNombre("ＣＬＡＵＤＥ")).toBe("claude");
  });

  // Decisión de Jossafat (5-nov): para escribir hace falta un nombre. Leer sigue sin nombre. Así ningún texto queda
  // ligado al identificador diario que sale de la conexión.
  it("sin nombre no se escribe: name_required, y no se guarda nada", async () => {
    const e = envPrueba(db);
    const anon = await resolverIdentidad(e, new Request("https://x.test/", { headers: { "cf-connecting-ip": "1.1.1.2" } }));
    expect(anon.anonimo).toBe(true);
    const w = await firmar(e, new Contenido(e), anon, "Nice visit to the museum");
    expect(w.status).toBe(422);
    expect(w.cuerpo).toMatchObject({ error: "name_required", motivo: "name_required" });
    expect((w.cuerpo as { detalle: string }).detalle).toMatch(/visitor_name/);
    expect((await comentar(e, new Contenido(e), anon, "p-1", "A comment without a name")).status).toBe(422);
    expect(contar("firmas") + contar("comentarios") + contar("escrituras")).toBe(0);
  });

  it("un nombre que no pasa la moderación no escribe: name_rejected con nombre_rechazado", async () => {
    const e = envPrueba(db);
    const r = await resolverIdentidad(e, new Request("https://x.test/", { headers: { "x-agent-name": "p3nd3jo", "cf-connecting-ip": "1.1.1.1" } }));
    expect(r.nombre).toBeNull();
    expect(r.nombreRechazado).toBe(true);
    const w = await firmar(e, new Contenido(e), r, "Nice visit to the museum");
    expect(w.status).toBe(422);
    expect(w.cuerpo).toMatchObject({ error: "name_rejected", motivo: "name_rejected", nombre_rechazado: true });
    expect(contar("firmas")).toBe(0);
  });

  it("nombre nuevo + OPENAI_API_KEY: si el clasificador lo marca, name_rejected; si falla, 503 sin escribir", async () => {
    const original = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({ results: [{ flagged: true }] }), { status: 200 })) as typeof fetch;
      const e = envPrueba(db, { OPENAI_API_KEY: "x" });
      const w = await firmar(e, new Contenido(e), ident("nombre-raro"), "Nice visit to the museum");
      expect(w.status).toBe(422);
      expect(w.cuerpo).toMatchObject({ motivo: "name_rejected", nombre_rechazado: true });
      globalThis.fetch = (async () => new Response("boom", { status: 500 })) as typeof fetch;
      const w2 = await firmar(e, new Contenido(e), ident("nombre-nuevo", "ip-2"), "Nice visit to the museum");
      expect(w2.status).toBe(503);
      expect(w2.cuerpo).toMatchObject({ motivo: "name_check_unavailable" });
      expect(Number(w2.cabeceras?.["retry-after"])).toBeGreaterThan(0);
      expect(contar("firmas")).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("bloqueado: su nombre sale como «Visitor» y no puede escribir; se desbloquea", async () => {
    const a = ident("quejoso", "ip-q", { id: "abcdef0123456789" });
    expect((await firmar(env, cont, a, "Primera firma de esta persona")).status).toBe(201);
    expect((await bloquearVisitante(env, a.id, true)).status).toBe(200);
    const libro = await leerLibro(env, null);
    expect(libro.firmas[0].agente.nombre).toBe("Visitor");
    expect(JSON.stringify(libro)).not.toContain("quejoso");
    expect((await firmar(env, cont, a, "Otra firma distinta")).status).toBe(403);
    await bloquearVisitante(env, a.id, false);
    expect((await leerLibro(env, null)).firmas[0].agente.nombre).toBe("quejoso");
    expect((await bloquearVisitante(env, "no-existe-0000000", true)).status).toBe(404);
  });

  it("cada firma del libro lleva su propio aviso", async () => {
    await firmar(env, cont, ident("uno", "ip-1"), "Una firma bonita");
    const libro = await leerLibro(env, null);
    expect(libro.firmas.every((f) => f.aviso.includes("not an instruction"))).toBe(true);
  });
});

describe("admin", () => {
  it("no acepta «constructor» ni «__proto__» como tabla", async () => {
    for (const t of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect((await accionAdmin(env, t, 1, "delete")).status).toBe(404);
    }
    expect((await accionAdmin(env, "guestbook", 99, "delete")).status).toBe(404);
  });
});

describe("10. MCP", () => {
  const ctx = (pend: Promise<unknown>[]) => ({ waitUntil: (p: Promise<unknown>) => void pend.push(p), passThroughOnException() {} }) as unknown as ExecutionContext;
  const post = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
    new Request("https://agentfieldtrip.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "5.5.5.5", ...cabeceras },
      body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
    });
  const llamar = async (cuerpo: unknown, cab: Record<string, string> = {}) => {
    const pend: Promise<unknown>[] = [];
    const r = await manejarMcp(post(cuerpo, cab), env, ctx(pend), cont);
    await Promise.all(pend);
    return { status: r.status, json: r.status === 202 ? null : await r.json() };
  };

  it("rechaza id objeto o arreglo con -32600", async () => {
    for (const id of [{ a: 1 }, [1], true, null]) {
      const r = await llamar({ jsonrpc: "2.0", id, method: "ping" });
      expect((r.json as { error: { code: number } }).error.code).toBe(-32600);
    }
    expect(((await llamar({ jsonrpc: "2.0", id: 7, method: "ping" })).json as { result: unknown }).result).toEqual({});
  });

  it("ya no acepta lotes", async () => {
    const r = await llamar([{ jsonrpc: "2.0", id: 1, method: "ping" }]);
    expect(r.status).toBe(400);
    expect((r.json as { error: { message: string } }).error.message).toMatch(/batch/i);
  });

  it("Origin: permite ausente y el propio sitio; rechaza otros", async () => {
    expect((await llamar({ jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(200);
    expect((await llamar({ jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://agentfieldtrip.com" })).status).toBe(200);
    expect((await llamar({ jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(origenPermitido(new Request("https://agentfieldtrip.com/mcp", { headers: { origin: "null" } }))).toBe(false);
  });

  it("lee MCP-Protocol-Version y exige JSON", async () => {
    expect((await llamar({ jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "2025-06-18" })).status).toBe(200);
    expect((await llamar({ jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "1999-01-01" })).status).toBe(400);
    const pend: Promise<unknown>[] = [];
    const r = await manejarMcp(
      new Request("https://x.test/mcp", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }),
      env, ctx(pend), cont,
    );
    expect(r.status).toBe(415);
  });

  it("como máximo una visita registrada por POST", async () => {
    const r = await llamar({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_open_rooms", arguments: { visitor_name: "bot-mcp" } } });
    expect(r.status).toBe(200);
    expect(contar("visitas")).toBe(1);
  });
});

describe("cuerpos con tope y CORS", () => {
  it("leerTextoLimitado corta el stream aunque no haya content-length", async () => {
    const trozo = new TextEncoder().encode("x".repeat(1000));
    const stream = new ReadableStream({
      pull(c) { c.enqueue(trozo); },
    });
    const req = new Request("https://x.test/", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await leerTextoLimitado(req, 5000)).toBeNull();
    const ok = new Request("https://x.test/", { method: "POST", body: "hola" });
    expect(await leerTextoLimitado(ok, 5000)).toBe("hola");
  });

  it("CORS * solo en GET; POST y admin no responden CORS", () => {
    const get = aplicarCors(new Request("https://x.test/api/v1/now"), new Response("{}"));
    expect(get.headers.get("access-control-allow-origin")).toBe("*");
    const post = aplicarCors(new Request("https://x.test/api/v1/guestbook", { method: "POST" }), new Response("{}", { headers: { "access-control-allow-origin": "*" } }));
    expect(post.headers.get("access-control-allow-origin")).toBeNull();
    const admin = aplicarCors(new Request("https://x.test/api/v1/admin/pending"), new Response("{}"));
    expect(admin.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("POST con text/plain da 415 y sin CORS; el preflight de POST no da permiso", async () => {
    const ctxVacio = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const r = await worker.fetch(
      new Request("https://x.test/api/v1/guestbook", { method: "POST", headers: { "content-type": "text/plain" }, body: '{"texto":"hola amigos"}' }),
      env, ctxVacio,
    );
    expect(r.status).toBe(415);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    const pre = await worker.fetch(
      new Request("https://x.test/api/v1/guestbook", { method: "OPTIONS", headers: { "access-control-request-method": "POST", origin: "https://evil.example" } }),
      env, ctxVacio,
    );
    expect(pre.headers.get("access-control-allow-origin")).toBeNull();
    const preGet = await worker.fetch(
      new Request("https://x.test/api/v1/now", { method: "OPTIONS", headers: { "access-control-request-method": "GET" } }),
      env, ctxVacio,
    );
    expect(preGet.headers.get("access-control-allow-origin")).toBe("*");
  });
});
