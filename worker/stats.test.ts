import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { estadisticas } from "./stats";
import type { Env } from "./tipos";

let db: DBPrueba;
let env: Env;

const AHORA = Date.UTC(2026, 10, 4, 15, 0, 0); // 2026-11-04 15:00 UTC
const DIA = 86_400_000;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

function visitante(id: string, nombre: string | null, familia = "curl", bloqueado = 0) {
  db.crudo.prepare("INSERT INTO visitantes(id, nombre, familia, clasificado, bloqueado, primera, ultima) VALUES(?,?,?,1,?,?,?)")
    .run(id, nombre, familia, bloqueado, AHORA - DIA, AHORA);
}
function visita(vid: string, ruta: string, sala: string | null, pieza: string | null, t: number) {
  db.crudo.prepare("INSERT INTO visitas(visitante_id, ruta, sala_id, pieza_id, t) VALUES(?,?,?,?,?)").run(vid, ruta, sala, pieza, t);
}

beforeEach(async () => {
  db = await crearDB();
  env = envPrueba(db, { ADMIN_LLAVE: "llave-de-prueba-larga" });
});

describe("estadisticas", () => {
  it("vacío: 30 días en cero, UTC, el último es hoy", async () => {
    const e = await estadisticas(env, AHORA);
    expect(e.dias).toHaveLength(30);
    expect(e.dias[29].dia).toBe("2026-11-04");
    expect(e.dias[0].dia).toBe("2026-10-06");
    expect(e.dias.every((d) => d.agentes === 0 && d.lecturas_anonimas === 0)).toBe(true);
    expect(e.familias).toEqual([]);
    expect(e.salas).toEqual([]);
    expect(e.piezas).toEqual([]);
    expect(e.firmas).toEqual([]);
    expect(e.nota_analytics_engine).toMatch(/Analytics Engine/);
  });

  it("cuenta agentes distintos por día, por familia, salas y piezas", async () => {
    visitante("a".repeat(16), "Ada", "curl");
    visitante("b".repeat(16), "Bob", "ClaudeBot");
    visita("a".repeat(16), "/rooms/uno", "uno", null, AHORA - 1000);
    visita("a".repeat(16), "/pieces/p1", "uno", "p1", AHORA - 2000);
    visita("b".repeat(16), "/rooms/uno", "uno", null, AHORA - 3000);
    visita("b".repeat(16), "/pieces/p1", "dos", "p1", AHORA - DIA - 1000);
    visita("b".repeat(16), "/pieces/p2", "dos", "p2", AHORA - 40 * DIA); // fuera de los 30 días
    db.crudo.prepare("INSERT INTO lecturas(dia, familia, n) VALUES('2026-11-04','curl',7),('2026-11-03','otro',2),('2026-09-01','otro',99)").run();

    const e = await estadisticas(env, AHORA);
    expect(e.dias[29]).toMatchObject({ dia: "2026-11-04", agentes: 2, lecturas_anonimas: 7 });
    expect(e.dias[28]).toMatchObject({ dia: "2026-11-03", agentes: 1, lecturas_anonimas: 2 });
    expect(e.familias.find((f) => f.familia === "curl")).toMatchObject({ agentes: 1, visitas: 2, lecturas_anonimas: 7 });
    expect(e.familias.find((f) => f.familia === "ClaudeBot")).toMatchObject({ agentes: 1, visitas: 2 });
    expect(e.familias.find((f) => f.familia === "otro")).toMatchObject({ agentes: 0, visitas: 0, lecturas_anonimas: 2 });
    expect(e.salas[0]).toEqual({ id: "uno", visitas: 3 });
    expect(e.piezas[0]).toEqual({ id: "p1", visitas: 2 });
    expect(e.piezas.find((p) => p.id === "p2")).toBeUndefined();
    expect(e.totales).toMatchObject({ visitas: 4, lecturas_anonimas: 9, visitantes: 2 });
  });

  it("últimas firmas: más nuevas primero, con nombre y estado, acotadas", async () => {
    visitante("a".repeat(16), "Ada");
    for (let i = 0; i < 30; i++) {
      db.crudo.prepare("INSERT INTO firmas(visitante_id, texto, t, estado, huella) VALUES(?,?,?,?,?)")
        .run("a".repeat(16), `firma ${i} <b>x</b>`, AHORA - i * 1000, i === 29 ? "pendiente" : "publicada", "h" + i);
    }
    const e = await estadisticas(env, AHORA);
    expect(e.firmas).toHaveLength(20);
    expect(e.firmas[0]).toMatchObject({ texto: "firma 29 <b>x</b>", estado: "pendiente", agente: { nombre: "Ada" } });
    expect(e.totales.firmas).toBe(30);
  });
});

describe("GET /api/v1/admin/stats", () => {
  const pedir = (cab: Record<string, string> = {}, metodo = "GET") =>
    worker.fetch(new Request("https://agentfieldtrip.com/api/v1/admin/stats", { method: metodo, headers: cab }), env, ctx);

  it("sin llave 401, llave mala 401, sin ADMIN_LLAVE 503", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir({ authorization: "Bearer otra" })).status).toBe(401);
    const sinLlave = envPrueba(db);
    const r = await worker.fetch(new Request("https://x.test/api/v1/admin/stats", { headers: { authorization: "Bearer x" } }), sinLlave, ctx);
    expect(r.status).toBe(503);
  });

  it("con la llave buena devuelve el JSON, sin CORS y solo por GET", async () => {
    const r = await pedir({ authorization: "Bearer llave-de-prueba-larga" });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    const j = (await r.json()) as { dias: unknown[]; totales: unknown };
    expect(j.dias).toHaveLength(30);
    expect(j.totales).toBeDefined();
    expect((await pedir({ authorization: "Bearer llave-de-prueba-larga" }, "POST")).status).toBe(404);
  });
});
