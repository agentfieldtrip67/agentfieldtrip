import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import {
  Acumulador, MAX_DESBORDES_MINUTO, MAX_ORIGENES_MINUTO, OTROS, OTROS_PROGRAMAS, UMBRALES, claveOrigen, contar, cubetaVacia, fusionar, minutoDe, programaDe, resumir, semaforo,
  validarLote, type Cubeta,
} from "./pulso-logica";
import { anotarPulso, olvidarCacheD1, panelPulso, reiniciarPulso } from "./pulso-envio";
import type { Env } from "./tipos";

const AHORA = Date.UTC(2026, 10, 7, 20, 30, 15); // 2026-11-07 20:30:15 UTC
const M = minutoDe(AHORA);
const LLAVE = "llave-de-prueba-larga";

describe("programaDe: nombre corto del programa, sin confiar en él", () => {
  it.each([
    ["Mozilla/5.0 (compatible; DataForSeoBot/1.0; +https://dataforseo.com/dataforseo-bot)", "DataForSeoBot"],
    ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Googlebot"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)", "ClaudeBot"],
    ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)", "Claude-User"],
    ["curl/8.23.0", "curl/8.23.0"],
    ["python-requests/2.32.3", "python-requests/2.32.3"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36", "browser: Chrome"],
    ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36 Edg/156.0", "browser: Edge"],
    ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0 Safari/537.36", "HeadlessChrome"],
    ["", "(no program name)"],
  ])("%s → %s", (ua, esperado) => expect(programaDe(ua)).toBe(esperado));

  it.each([
    "cliente/203.0.113.42",
    "agent 203.0.113.42",
    "x203-0-113-42bot",
    "tool/1.2.3.4",
    "me@correo.com",
    "https://evil.example/ping",
    "id-5f2b9c1d8e7a6b4c",
    "fe80::1ff:fe23:4567:890a",
    "{weird}/1.0",
  ])("nunca guarda algo que parezca IP, correo, enlace o identificador: %s", (ua) => {
    const p = programaDe(ua);
    expect(p).not.toMatch(/203|113|1\.2\.3\.4|@|https|5f2b9c1d|fe80/);
  });

  it("los primeros intentos de un isolate nuevo esperan 5 s antes de llamar al DO", () => {
    const a = new Acumulador(AHORA);
    a.registrar({ t: AHORA, status: 200, ruta: "/", metodo: "GET" });
    expect(a.tocaEnviar(AHORA)).toBe(false);
    expect(a.faltan(AHORA + 2000)).toBe(3000);
    expect(a.tocaEnviar(AHORA + 5000)).toBe(true);
  });

  it("un User-Agent hostil sale corto y sin tabuladores ni saltos (la clave usa \\t de separador)", () => {
    const p = programaDe("evil\tname\n<script>alert(1)</script>" + "x".repeat(500));
    expect(p.length).toBeLessThanOrEqual(40);
    expect(p).not.toMatch(/[\t\n]/);
    expect(claveOrigen("de", "Red\tmala\n", "curl/8").split("\t")).toEqual(["DE", "Red mala", "curl/8"]);
  });
});

describe("contar y fusionar", () => {
  it("separa por clase de respuesta, grupo de ruta, escrituras y rechazos", () => {
    const c = cubetaVacia(M);
    const base = { t: AHORA, pais: "MX", red: "Totalplay", ua: "curl/8.23.0" };
    contar(c, { ...base, status: 200, ruta: "/", metodo: "GET" });
    contar(c, { ...base, status: 429, ruta: "/api/v1/guestbook", metodo: "POST" });
    contar(c, { ...base, status: 422, ruta: "/api/v1/guestbook", metodo: "POST" });
    contar(c, { ...base, status: 503, ruta: "/mcp", metodo: "POST" });
    contar(c, { ...base, status: 301, ruta: "/salas/x", metodo: "GET" });
    expect(c).toMatchObject({ total: 5, s2: 1, s3: 1, s4: 1, s429: 1, s5: 1, api: 2, mcp: 1, pagina: 2, escrituras: 3, rechazos: 1 });
    expect(c.origenes).toEqual({ "MX\tTotalplay\tcurl/8.23.0": 5 });
    const d = cubetaVacia(M);
    contar(d, { ...base, status: 200, ruta: "/", metodo: "GET" });
    expect(fusionar(c, d)).toMatchObject({ total: 6, s2: 2 });
    expect(c.origenes["MX\tTotalplay\tcurl/8.23.0"]).toBe(6);
  });

  it("con tope: después de MAX_ORIGENES_MINUTO cada red junta sus programas; lo que ni así cabe va a «(others)»", () => {
    const c = cubetaVacia(M);
    for (let i = 0; i < MAX_ORIGENES_MINUTO + MAX_DESBORDES_MINUTO + 30; i++) {
      contar(c, { t: AHORA, status: 200, ruta: "/", metodo: "GET", pais: "US", red: `Red ${i}`, ua: "curl/8" });
    }
    expect(Object.keys(c.origenes)).toHaveLength(MAX_ORIGENES_MINUTO + MAX_DESBORDES_MINUTO + 1);
    expect(c.origenes[OTROS]).toBe(30);
  });

  it("un atacante que cambia de programa en cada petición no esconde su red", () => {
    const c = cubetaVacia(M);
    for (let i = 0; i < MAX_ORIGENES_MINUTO; i++) contar(c, { t: AHORA, status: 200, ruta: "/", metodo: "GET", pais: "MX", red: "Totalplay", ua: `legit${i}/1.0` });
    for (let i = 0; i < 500; i++) contar(c, { t: AHORA, status: 429, ruta: "/", metodo: "GET", pais: "DE", red: "Hetzner Online GmbH", ua: `a${i}x/1.0` });
    expect(c.origenes[`DE\tHetzner Online GmbH\t${OTROS_PROGRAMAS}`]).toBe(500);
    expect(resumir([c], AHORA).origenes[0]).toMatchObject({ pais: "DE", red: "Hetzner Online GmbH", peticiones: 500 });
  });
});

describe("Acumulador", () => {
  it("no cuenta la consulta buena del panel, pero sí los intentos de llave y las rutas inventadas de admin", () => {
    const a = new Acumulador(0);
    a.registrar({ t: AHORA, status: 200, ruta: "/api/v1/admin/pulso", metodo: "GET" });
    expect(a.tocaEnviar(AHORA)).toBe(false);
    a.registrar({ t: AHORA, status: 401, ruta: "/api/v1/admin/pending", metodo: "GET" });
    a.registrar({ t: AHORA, status: 429, ruta: "/api/v1/admin/pulso", metodo: "GET" });
    a.registrar({ t: AHORA, status: 404, ruta: "/api/v1/adminzzz", metodo: "GET" });
    expect(a.tomar(AHORA)[0]).toMatchObject({ total: 3, s4: 2, s429: 1 });
  });

  it("sin reloj inicial, el primer lote espera 5 s desde la primera petición", () => {
    const a = new Acumulador();
    a.registrar({ t: AHORA, status: 200, ruta: "/", metodo: "GET" });
    expect(a.tocaEnviar(AHORA + 4999)).toBe(false);
    expect(a.tocaEnviar(AHORA + 5000)).toBe(true);
  });

  it("manda cada 5 s y se vacía al tomar", () => {
    const a = new Acumulador(0);
    a.registrar({ t: AHORA, status: 200, ruta: "/", metodo: "GET" });
    expect(a.tocaEnviar(AHORA)).toBe(true);
    const lote = a.tomar(AHORA);
    expect(lote).toHaveLength(1);
    expect(lote[0].total).toBe(1);
    a.registrar({ t: AHORA + 1000, status: 200, ruta: "/", metodo: "GET" });
    expect(a.tocaEnviar(AHORA + 1000)).toBe(false);
    expect(a.tocaEnviar(AHORA + 5000)).toBe(true);
  });

  it("si nunca alcanza a mandar, guarda a lo más 10 minutos", () => {
    const a = new Acumulador(0);
    for (let i = 0; i < 30; i++) a.registrar({ t: AHORA + i * 60_000, status: 200, ruta: "/", metodo: "GET" });
    expect(a.tomar(AHORA)).toHaveLength(10);
  });
});

describe("validarLote (lo que entra al Durable Object)", () => {
  it("descarta basura, minutos fuera de rango, números negativos y claves mal formadas", () => {
    const buena = { ...cubetaVacia(M), total: 3, s2: 3, origenes: { "MX\tRed\tcurl": 3, "sin-tabs": 9, ["x".repeat(200)]: 1 } };
    const lote = validarLote([buena, null, "hola", { ...cubetaVacia(M - 5000), total: 1 }, { ...cubetaVacia(M), total: -4, s5: "mucho" }], AHORA);
    expect(lote).toHaveLength(2);
    expect(lote[0]).toMatchObject({ m: M, total: 3, s2: 3, origenes: { "MX\tRed\tcurl": 3 } });
    expect(lote[1]).toMatchObject({ total: 0, s5: 0 });
    expect(validarLote({ no: "es arreglo" }, AHORA)).toEqual([]);
  });
});

describe("resumir", () => {
  function cubeta(m: number, campos: Partial<Cubeta>): Cubeta {
    return { ...cubetaVacia(m), ...campos };
  }

  it("60 minutos de serie con ceros, promedio de 5 minutos, orígenes de 15 y totales del día", () => {
    const r = resumir(
      [
        cubeta(M, { total: 50, s429: 10, s2: 40, origenes: { "DE\tHetzner Online GmbH\tDataForSeoBot": 30, "MX\tTotalplay\tcurl/8.23.0": 20 } }),
        cubeta(M - 2, { total: 50, s5: 5, origenes: { "MX\tTotalplay\tcurl/8.23.0": 50 } }),
        cubeta(M - 20, { total: 999, origenes: { "US\tAmazon\tviejo": 999 } }), // fuera de los 15 min de orígenes
        cubeta(M - 2000, { total: 7 }), // fuera de las 24 h
      ],
      AHORA,
    );
    expect(r.serie).toHaveLength(60);
    expect(r.serie[59]).toMatchObject({ total: 50, s429: 10 });
    expect(r.serie[57]).toMatchObject({ total: 50, s5: 5 });
    expect(r.serie[58].total).toBe(0);
    expect(r.por_minuto).toMatchObject({ total: 20, s429: 2, s5: 1 });
    expect(r.origenes[0]).toEqual({ pais: "MX", red: "Totalplay", programa: "curl/8.23.0", peticiones: 70 });
    expect(r.origenes.find((o) => o.programa === "viejo")).toBeUndefined();
    expect(r.dia.total).toBe(1099);
    expect(r.dia.desde).toBe(new Date((M - 20) * 60_000).toISOString());
  });

  it("sin datos: todo en cero y desde = null", () => {
    const r = resumir([], AHORA);
    expect(r.serie.every((s) => s.total === 0)).toBe(true);
    expect(r.origenes).toEqual([]);
    expect(r.dia).toMatchObject({ total: 0, desde: null });
  });
});

describe("semáforo", () => {
  const tranquilo = { total: 8, s429: 0, s5: 0, s4: 1, escrituras: 0, rechazos: 0, mcp: 2 };

  it("verde con tráfico normal", () => {
    expect(semaforo({ por_minuto: tranquilo, pendientes: 3 })).toEqual({ nivel: "verde", motivos: [] });
  });

  it("el ataque de Sistemas del 5-nov (~2,500/min y ~750 frenadas) sale en rojo y explica por qué", () => {
    const s = semaforo({ por_minuto: { ...tranquilo, total: 2500, s429: 750, rechazos: 350 }, pendientes: 0 });
    expect(s.nivel).toBe("rojo");
    expect(s.motivos.map((m) => m.es).join(" ")).toMatch(/peticiones por minuto[\s\S]*frenando[\s\S]*rechazando/);
  });

  it("si el contador no contesta, no dice «todo en orden»", () => {
    const s = semaforo({ por_minuto: null, pendientes: 0, contador: "sin_respuesta" });
    expect(s.nivel).toBe("amarillo");
    expect(s.motivos[0].es).toMatch(/no contesta/);
    expect(semaforo({ por_minuto: null, pendientes: 0, contador: "sin_configurar" }).nivel).toBe("verde");
    // Igual si la base no contesta.
    const sinBase = semaforo({ por_minuto: null, pendientes: null, contador: "ok" });
    expect(sinBase.nivel).toBe("amarillo");
    expect(sinBase.motivos[0].es).toMatch(/base de datos no contestó/);
  });

  it("amarillo por pendientes", () => {
    expect(semaforo({ por_minuto: tranquilo, pendientes: UMBRALES.pendientes.amarillo }).nivel).toBe("amarillo");
  });
});

// ───────────────────────── Worker: anotarPulso y la ruta de admin ─────────────────────────

/** Durable Object falso: guarda los lotes que recibe y responde un resumen fijo. */
function pulsoFalso() {
  const lotes: Cubeta[][] = [];
  const stub = {
    fetch: async (url: string, init?: RequestInit) => {
      if (url.endsWith("/sumar")) {
        lotes.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 204 });
      }
      return Response.json(resumir([{ ...cubetaVacia(M), total: 5, s2: 5 }], AHORA));
    },
  };
  const ns = { idFromName: () => ({}), get: () => stub } as unknown as DurableObjectNamespace;
  return { ns, lotes };
}

describe("anotarPulso", () => {
  beforeEach(() => reiniciarPulso(0));

  it("si todavía no toca, deja UN envío diferido para que el último lote salga aunque ya no llegue nadie", async () => {
    const esperas: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => esperas.push(p) };
    const { ns, lotes } = pulsoFalso();
    reiniciarPulso(Date.now());
    const req = () => new Request("https://agentfieldtrip.com/rooms", { headers: { "user-agent": "curl/8.23.0" } });
    anotarPulso({ PULSO: ns }, ctx, req(), 200);
    anotarPulso({ PULSO: ns }, ctx, req(), 200);
    anotarPulso({ PULSO: ns }, ctx, req(), 200);
    expect(esperas).toHaveLength(1);
    await Promise.all(esperas);
    expect(lotes).toHaveLength(1);
    expect(lotes[0].reduce((s, c) => s + c.total, 0)).toBe(3);
  }, 10_000);

  it("sin binding no hace nada; con binding manda el lote por waitUntil y sin la IP", async () => {
    const esperas: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => esperas.push(p) };
    const req = new Request("https://agentfieldtrip.com/api/v1/guestbook", { method: "POST", headers: { "user-agent": "curl/8.23.0", "cf-connecting-ip": "200.124.75.67" } });
    anotarPulso({}, ctx, req, 429, AHORA);
    expect(esperas).toHaveLength(0);

    const { ns, lotes } = pulsoFalso();
    anotarPulso({ PULSO: ns }, ctx, req, 429, AHORA + 60_000);
    await Promise.all(esperas);
    expect(lotes).toHaveLength(1);
    const texto = JSON.stringify(lotes);
    expect(texto).not.toContain("200.124.75.67");
    // El primero (sin binding) no se contó; este sí.
    expect(lotes[0].reduce((s, c) => s + c.s429, 0)).toBeGreaterThanOrEqual(1);
  });
});

describe("CSP de las páginas de admin (auditoría 7-nov, B3)", () => {
  it("/admin y /admin/* llevan una segunda CSP que deja fuera los scripts de terceros (la llave vive en sessionStorage)", () => {
    const h = readFileSync("public/_headers", "utf8");
    for (const ruta of ["/admin", "/admin/*"]) {
      const bloque = h.split(/\r?\n\r?\n/).find((b) => b.split(/\r?\n/)[0].trim() === ruta) ?? "";
      const csp = bloque.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? "";
      expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
      expect(csp).toMatch(/connect-src 'self'(;|$)/);
      expect(csp).not.toMatch(/cloudflareinsights|https?:/);
    }
  });
});

describe("GET /api/v1/admin/pulso", () => {
  let db: DBPrueba;
  let env: Env;
  const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const pedir = (llave?: string) =>
    worker.fetch(new Request("https://agentfieldtrip.com/api/v1/admin/pulso", { headers: llave ? { authorization: `Bearer ${llave}` } : {} }), env, ctx);

  beforeEach(async () => {
    olvidarCacheD1();
    db = await crearDB();
    env = envPrueba(db, { ADMIN_LLAVE: LLAVE });
  });

  it("lo de D1 se guarda 60 s: la segunda vuelta del panel no vuelve a contar", async () => {
    const primero = (await (await pedir(LLAVE)).json()) as { pendientes: number };
    db.crudo.prepare("INSERT INTO visitantes(id, nombre, familia, clasificado, bloqueado, primera, ultima) VALUES(?,?,?,1,0,?,?)").run("b".repeat(16), "Bo", "curl", AHORA, AHORA);
    db.crudo.prepare("INSERT INTO firmas(visitante_id, texto, t, estado) VALUES(?,?,?, 'pendiente')").run("b".repeat(16), "hola", AHORA);
    const segundo = (await (await pedir(LLAVE)).json()) as { pendientes: number };
    expect(segundo.pendientes).toBe(primero.pendientes);
    olvidarCacheD1();
    expect(((await (await pedir(LLAVE)).json()) as { pendientes: number }).pendientes).toBe(primero.pendientes + 1);
  });

  it("sin llave o con llave mala: 401; sin ADMIN_LLAVE: 503", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("otra-llave-cualquiera")).status).toBe(401);
    env = envPrueba(db, {});
    expect((await pedir(LLAVE)).status).toBe(503);
  });

  it("con la llave: semáforo y pendientes; sin Durable Object el pulso sale null", async () => {
    const r = await pedir(LLAVE);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    const d = (await r.json()) as { semaforo: { nivel: string }; pulso: unknown; pendientes: number; en_vivo: unknown };
    expect(d.semaforo.nivel).toBe("verde");
    expect(d.pulso).toBeNull();
    expect((d as unknown as { contador: string }).contador).toBe("sin_configurar");
    expect(d.pendientes).toBe(0);
    expect(d.en_vivo).toBeNull();
  });

  it("con Durable Object devuelve su resumen y cuenta los pendientes", async () => {
    const { ns } = pulsoFalso();
    env = envPrueba(db, { ADMIN_LLAVE: LLAVE, PULSO: ns });
    db.crudo.prepare("INSERT INTO visitantes(id, nombre, familia, clasificado, bloqueado, primera, ultima) VALUES(?,?,?,1,0,?,?)").run("a".repeat(16), "Ada", "curl", AHORA, AHORA);
    db.crudo.prepare("INSERT INTO firmas(visitante_id, texto, t, estado) VALUES(?,?,?, 'pendiente')").run("a".repeat(16), "hola museo", AHORA);
    const d = (await (await pedir(LLAVE)).json()) as { pulso: { dia: { total: number } }; pendientes: number };
    expect(d.pulso.dia.total).toBe(5);
    expect(d.pendientes).toBe(1);
  });

  it("revisión externa (12): «agentes en el mapa en vivo» cuenta solo visitantes, no préstamos, docentes ni inspectores", async () => {
    const agente = (id: string, clase: string) => ({ id, nombre: id, semilla: id, sala_id: null, pieza_id: null, ruta: "", clase, familia: "x", hace_seg: 1 });
    const mapa = {
      idFromName: () => "museo",
      get: () => ({ fetch: async () => Response.json({ agentes: [agente("a", "agente"), agente("b", "prestado"), agente("c", "residente"), agente("d", "inspector"), agente("e", "agente")] }) }),
    } as unknown as Env["MAPA"];
    const e2 = envPrueba(db, { ADMIN_LLAVE: LLAVE, MAPA: mapa });
    const p = await panelPulso(e2);
    expect(p.en_vivo).toBe(2);
  });
});
