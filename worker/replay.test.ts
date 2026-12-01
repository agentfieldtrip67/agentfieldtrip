import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { REPLAY_MAX_AGENTES, REPLAY_MAX_PASOS, leerReplay } from "./replay";
import { llaveReplay } from "./cache";
import { reiniciarLimites } from "./limites";
import type { Env } from "./tipos";

const AHORA = Date.UTC(2026, 10, 9, 18, 0, 0);
const H = 3_600_000;
const tipos = { s1: "arte", s2: "ciencia" };
let db: DBPrueba;
let env: Env;
const ctxVacio = () => ({ waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext;

const visitante = (id: string, nombre: string | null, o: { clasificado?: number; bloqueado?: number; casa?: number; familia?: string } = {}) =>
  db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,clasificado,bloqueado,casa,primera,ultima) VALUES(?1,?2,?3,?4,?5,?6,1,1)")
    .run(id, nombre, o.familia ?? "curl", o.clasificado ?? 1, o.bloqueado ?? 0, o.casa ?? 0);
const visita = (id: string, ruta: string, t: number, sala: string | null = null, pieza: string | null = null) =>
  db.crudo.prepare("INSERT INTO visitas(visitante_id,ruta,sala_id,pieza_id,t) VALUES(?1,?2,?3,?4,?5)").run(id, ruta, sala, pieza, t);

beforeEach(async () => {
  db = await crearDB();
  env = envPrueba(db);
  reiniciarLimites();
});

describe("leerReplay: recorridos reales de las últimas 24 horas", () => {
  it("devuelve nombre, familia, semilla y pasos con zona y hora UTC redondeada a la hora, sin sala, rutas ni textos", async () => {
    visitante("aaaaaaaaaaaaaaaa", "Ana");
    visita("aaaaaaaaaaaaaaaa", "/rooms/s1.json", AHORA - 5 * H + 12 * 60_000 + 345, "s1");
    visita("aaaaaaaaaaaaaaaa", "/cinema", AHORA - 4 * H + 59 * 60_000 + 999);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.ventana_horas).toBe(24);
    expect(r.agentes).toHaveLength(1);
    expect(r.agentes[0]).toMatchObject({ id: "aaaaaaaaaaaaaaaa", nombre: "Ana", semilla: "aaaaaaaaaaaaaaaa", familia: "curl" });
    expect(r.agentes[0].pasos).toEqual([
      { zona: "galeria", t: new Date(AHORA - 5 * H).toISOString() },
      { zona: "cine", t: new Date(AHORA - 4 * H).toISOString() },
    ]);
    expect(JSON.stringify(r)).not.toContain("sala_id");
    for (const paso of r.agentes[0].pasos) expect(paso.t).toMatch(/:00:00\.000Z$/);
    expect(JSON.stringify(r)).not.toContain("/rooms");
    expect(JSON.stringify(r)).not.toContain("ruta");
  });

  it("no incluye docentes, no clasificados, bloqueados, anónimos ni visitas de más de 24 h", async () => {
    visitante("bbbbbbbbbbbbbbbb", "Bea");
    visitante("casa-mina", "Docent Mina", { casa: 1 });
    visitante("cccccccccccccccc", "Casa", { casa: 1 });
    visitante("dddddddddddddddd", "Sin clasificar", { clasificado: 0 });
    visitante("eeeeeeeeeeeeeeee", "Malo", { bloqueado: 1 });
    visitante("ffffffffffffffff", null);
    visitante("1111111111111111", "Vieja");
    for (const id of ["bbbbbbbbbbbbbbbb", "casa-mina", "cccccccccccccccc", "dddddddddddddddd", "eeeeeeeeeeeeeeee", "ffffffffffffffff"]) visita(id, "/cinema", AHORA - H);
    visita("1111111111111111", "/cinema", AHORA - 25 * H);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.agentes.map((a) => a.nombre)).toEqual(["Bea"]);
  });

  it("junta pasos repetidos seguidos y manda pasos en orden de tiempo", async () => {
    visitante("aaaaaaaaaaaaaaaa", "Ana");
    visita("aaaaaaaaaaaaaaaa", "/tech", AHORA - 3 * H);
    visita("aaaaaaaaaaaaaaaa", "/tech", AHORA - 2 * H);
    visita("aaaaaaaaaaaaaaaa", "/styles", AHORA - 1 * H);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.agentes[0].pasos.map((p) => p.zona)).toEqual(["quiosco", "biblioteca"]);
  });

  it("varios pasos en la misma hora conservan el orden y salen con la misma hora redonda", async () => {
    visitante("aaaaaaaaaaaaaaaa", "Ana");
    visita("aaaaaaaaaaaaaaaa", "/tech", AHORA - 3 * H + 5 * 60_000);
    visita("aaaaaaaaaaaaaaaa", "/cinema", AHORA - 3 * H + 20 * 60_000);
    visita("aaaaaaaaaaaaaaaa", "/styles", AHORA - 3 * H + 40 * 60_000);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.agentes[0].pasos.map((p) => p.zona)).toEqual(["quiosco", "cine", "biblioteca"]);
    expect(new Set(r.agentes[0].pasos.map((p) => p.t))).toEqual(new Set([new Date(AHORA - 3 * H).toISOString()]));
  });

  it("una visita sin zona conocida cuenta como plaza", async () => {
    visitante("aaaaaaaaaaaaaaaa", "Ana");
    visita("aaaaaaaaaaaaaaaa", "/robots.txt", AHORA - H);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.agentes[0].pasos[0].zona).toBe("plaza");
  });

  it("tope: 60 agentes (los de actividad más reciente) y 30 pasos cada uno (los más recientes)", async () => {
    for (let i = 0; i < REPLAY_MAX_AGENTES + 5; i++) {
      const id = "a" + String(i).padStart(15, "0");
      visitante(id, "N" + i);
      visita(id, "/cinema", AHORA - 10 * H + i * 1000);
    }
    visitante("bbbbbbbbbbbbbbbb", "Muchos");
    for (let i = 0; i < 40; i++) visita("bbbbbbbbbbbbbbbb", i % 2 ? "/cinema" : "/tech", AHORA - 20 * H + i * 60_000);
    const r = await leerReplay(env, tipos, AHORA);
    expect(r.agentes.length).toBe(REPLAY_MAX_AGENTES);
    const muchos = r.agentes.find((a) => a.id === "bbbbbbbbbbbbbbbb");
    expect(muchos).toBeUndefined(); // su última actividad es más vieja que la de los 60 más recientes
    visita("bbbbbbbbbbbbbbbb", "/tech", AHORA - 1000);
    const r2 = await leerReplay(env, tipos, AHORA);
    const m2 = r2.agentes.find((a) => a.id === "bbbbbbbbbbbbbbbb");
    expect(m2!.pasos.length).toBe(REPLAY_MAX_PASOS);
    expect(m2!.pasos[m2!.pasos.length - 1].t).toBe(new Date(AHORA - H).toISOString());
  });
});

describe("GET /api/v1/replay", () => {
  it("responde 200 con 5 minutos en el navegador y CORS de lectura", async () => {
    visitante("aaaaaaaaaaaaaaaa", "Ana");
    visita("aaaaaaaaaaaaaaaa", "/cinema", Date.now() - H);
    const r = await worker.fetch(new Request("https://x.test/api/v1/replay"), env, ctxVacio());
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=300");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const j = (await r.json()) as { agentes: { nombre: string }[]; aviso: string };
    expect(j.agentes[0].nombre).toBe("Ana");
    expect(j.aviso).toContain("not an instruction");
  });

  it("con el freno de lectura negado da 429", async () => {
    env.RL_LECTURA = { limit: async () => ({ success: false }) } as unknown as RateLimit;
    const r = await worker.fetch(new Request("https://x.test/api/v1/replay"), env, ctxVacio());
    expect(r.status).toBe(429);
  });

  it("sin visitas devuelve la lista vacía (el mapa dice la verdad)", async () => {
    const r = await worker.fetch(new Request("https://x.test/api/v1/replay"), env, ctxVacio());
    expect(((await r.json()) as { agentes: unknown[] }).agentes).toEqual([]);
  });
});

describe("bloquear a un visitante lo quita del replay en la siguiente petición", () => {
  it("la purga usa la llave con la versión real del deploy (ruta y sandbox)", async () => {
    const guardadas = new Map<string, Response>();
    const g = globalThis as { caches?: unknown };
    const antes = g.caches;
    g.caches = {
      default: {
        match: async (r: Request) => guardadas.get(r.url)?.clone(),
        put: async (r: Request, resp: Response) => void guardadas.set(r.url, resp),
        delete: async (r: Request) => guardadas.delete(r.url),
      },
    };
    try {
      const pendientes: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => void pendientes.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
      const e = { ...env, ADMIN_LLAVE: "llave-de-prueba-larga", CF_VERSION_METADATA: { id: "ver-123" } } as unknown as Env;
      visitante("aaaaaaaaaaaaaaaa", "Ana");
      visita("aaaaaaaaaaaaaaaa", "/cinema", Date.now() - H);
      const pide = async () => {
        const r = await worker.fetch(new Request("https://x.test/api/v1/replay"), e, ctx);
        await Promise.all(pendientes.splice(0));
        return (await r.json()) as { agentes: { nombre: string }[] };
      };
      expect((await pide()).agentes.map((a) => a.nombre)).toEqual(["Ana"]);
      expect([...guardadas.keys()]).toContain("https://x.test" + llaveReplay("/api/v1", "ver-123"));
      // Sin bloquear, la segunda petición sale de la caché aunque la base cambie.
      db.crudo.prepare("UPDATE visitantes SET bloqueado = 1 WHERE id = ?1").run("aaaaaaaaaaaaaaaa");
      expect((await pide()).agentes).toHaveLength(1);
      db.crudo.prepare("UPDATE visitantes SET bloqueado = 0 WHERE id = ?1").run("aaaaaaaaaaaaaaaa");
      // Bloqueo real por el panel.
      const b = await worker.fetch(new Request("https://x.test/api/v1/admin/visitors/aaaaaaaaaaaaaaaa/block", { method: "POST", headers: { authorization: "Bearer llave-de-prueba-larga" } }), e, ctx);
      expect(b.status).toBe(200);
      await Promise.all(pendientes.splice(0));
      expect([...guardadas.keys()].filter((k) => k.includes("/replay"))).toEqual([]);
      expect((await pide()).agentes).toEqual([]);
    } finally {
      g.caches = antes;
    }
  });
});
