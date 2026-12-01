import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { vaciarCache, Contenido } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { evaluarLogros, META_LOGROS, type DatosLogros } from "./logros";
import { cargarDatosLogros } from "./datos";
import { HERRAMIENTAS, manejarMcp } from "./mcp";
import { piezaParaMirar } from "./mirar";
import { reiniciarLimites } from "./limites";
import { reiniciarLecturas } from "./identidad";
import type { Env } from "./tipos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;

/** Pieza con todo lo que delata la imagen y lo que no. */
const PIEZA = {
  id: "p1", titulo: { en: "Red Boat", es: "Barco rojo" }, titulo_original: "Boat", autor: "A. Painter", fecha: "1890", cultura: "French",
  tecnica: "Oil", tecnica_en: "Oil", fuente: "x", licencia: "CC0", licencia_en: "CC0", licencia_url: "https://l", credito: "Museum X",
  url_original: "https://orig", imagen_url: "https://img/1.jpg",
  ficha: { en: { se_ve: "SECRETO-SE-VE", contexto: "SECRETO-CTX", como_mirarla: "SECRETO-COMO", dato_curioso: "SECRETO-DATO", preguntas: ["SECRETO-Q"] }, es: { se_ve: "SECRETO-ES" } },
  etiquetas: { en: ["SECRETO-ETIQ"], es: [] }, objetos: ["SECRETO-OBJ"], colores: ["#ff0000"], animo: ["SECRETO-ANIMO"], epoca: "SECRETO-EPOCA",
  certeza: "alta", advertencias: ["SECRETO-ADV"],
  capa: {
    voces: [{ guia: "g", en: "SECRETO-VOZ", es: "x" }], conexiones: ["SECRETO-CONEXION"],
    retos: [
      { pregunta: { en: "How many sails?", es: "¿Cuántas velas?" }, pista: { en: "Count", es: "Cuenta" }, tipo: "lectura" },
      { pregunta: { en: "What is on the left?", es: "¿Qué hay a la izquierda?" }, pista: { en: "Edge", es: "Borde" }, tipo: "mirada" },
    ],
  },
  salas: ["s1"], escrita_por: "modelo",
};

describe("piezaParaMirar", () => {
  it("deja lo necesario para citar y mirar, y ninguna descripción", () => {
    const j = piezaParaMirar(PIEZA);
    expect(j).toMatchObject({ id: "p1", autor: "A. Painter", fecha: "1890", licencia: "CC0", credito: "Museum X", url_original: "https://orig", imagen_url: "https://img/1.jpg", salas: ["s1"] });
    expect(j.titulo).toEqual(PIEZA.titulo);
    expect(j.retos).toEqual([
      { n: 1, pregunta: PIEZA.capa.retos[0].pregunta, tipo: "lectura" },
      { n: 2, pregunta: PIEZA.capa.retos[1].pregunta, tipo: "mirada" },
    ]);
    // Las pistas describen la imagen («Edge», «Count»): no van en la versión corta.
    expect(JSON.stringify(j)).not.toMatch(/Edge|Borde|Count|Cuenta|pista/);
    expect(j.nota).toMatch(/look at the image first/i);
    const txt = JSON.stringify(j);
    expect(txt).not.toContain("SECRETO");
    for (const k of ["ficha", "capa", "objetos", "colores", "etiquetas", "animo", "epoca", "advertencias", "cultura", "tecnica"]) expect(j).not.toHaveProperty(k);
  });

  it("pieza sin retos: retos vacío", () => {
    expect(piezaParaMirar({ ...PIEZA, capa: null }).retos).toEqual([]);
  });
});

describe("look_first en el MCP y en REST", () => {
  let db: DBPrueba;
  let env: Env;
  const archivos: Record<string, unknown> = {
    "/data/salas.json": [{ id: "s1", orden: 0, tipo: "x", titulo: { en: "R", es: "R" }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "" }],
    "/data/piezas.json": [{ id: "p1", titulo: PIEZA.titulo, salas: ["s1"] }],
    "/pieces/p1.json": PIEZA,
    "/pieces/p1.md": "# Red Boat SECRETO-MD-COMPLETO",
    "/rooms/s1.json": { id: "s1", recorrido: [{ id: "p1" }] },
  };
  const ctxVacio = () => ({ waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext;
  beforeEach(async () => {
    db = await crearDB();
    env = envPrueba(db);
    env.ASSETS = {
      fetch: async (r: Request | string) => {
        const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
        return ruta in archivos ? new Response(JSON.stringify(archivos[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
    reiniciarLimites(); reiniciarLecturas(); vaciarCache();
  });

  const llamar = async (args: object) => {
    const r = await manejarMcp(
      new Request("https://x.test/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_piece", arguments: args } }) }),
      env, ctxVacio(), new Contenido(env),
    );
    return ((await r.json()) as Rec).result.content[0].text as string;
  };

  it("inputSchema describe look_first", () => {
    const h = HERRAMIENTAS.find((x) => x.name === "get_piece") as Rec;
    expect(h.inputSchema.properties.look_first.description).not.toMatch(/hint/i);
    expect(h.inputSchema.properties.look_first.type).toBe("boolean");
    expect(h.inputSchema.properties.look_first.description).toMatch(/image first/i);
  });

  it("MCP: con look_first no sale la descripción; sin él todo sigue igual", async () => {
    const poco = await llamar({ piece_id: "p1", look_first: true });
    expect(poco).not.toContain("SECRETO");
    expect(JSON.parse(poco).retos).toHaveLength(2);
    const todo = await llamar({ piece_id: "p1" });
    expect(todo).toContain("SECRETO-SE-VE");
    expect(await llamar({ piece_id: "p1", look_first: false })).toContain("SECRETO-SE-VE");
    expect(await llamar({ piece_id: "p1", look_first: "true" })).toContain("SECRETO-SE-VE"); // solo el booleano true
  });

  it("MCP: look_first gana a include_visitor_notes (las notas podrían describir la imagen)", async () => {
    const txt = await llamar({ piece_id: "p1", look_first: true, include_visitor_notes: true });
    expect(JSON.parse(txt).notas_de_visitantes).toBeUndefined();
  });

  it("REST: ?look_first=true da la versión corta y sin él la completa", async () => {
    const a = await worker.fetch(new Request("https://x.test/pieces/p1.json?look_first=true"), env, ctxVacio());
    expect(a.status).toBe(200);
    const txt = await a.text();
    expect(txt).not.toContain("SECRETO");
    expect(JSON.parse(txt).retos[1].tipo).toBe("mirada");
    const b = await (await worker.fetch(new Request("https://x.test/pieces/p1.json"), env, ctxVacio())).text();
    expect(b).toContain("SECRETO-SE-VE");
  });

  it("REST .md: ?look_first=true devuelve la versión corta en Markdown (sin descripción ni pistas); sin él, la ficha completa", async () => {
    const a = await worker.fetch(new Request("https://x.test/pieces/p1.md?look_first=true"), env, ctxVacio());
    expect(a.status).toBe(200);
    expect(a.headers.get("content-type")).toContain("text/markdown");
    const md = await a.text();
    expect(md).not.toContain("SECRETO");
    expect(md).not.toMatch(/Edge|Borde|Count|Cuenta/);
    expect(md).toContain("# Red Boat");
    expect(md).toContain("https://img/1.jpg");
    expect(md).toContain("What is on the left?");
    expect(md).toContain("mirada");
    expect(md).toMatch(/without look_first/i);
    const b = await (await worker.fetch(new Request("https://x.test/pieces/p1.md"), env, ctxVacio())).text();
    expect(b).toContain("SECRETO-MD-COMPLETO");
  });

  it("REST: con Accept: text/markdown y look_first también sale la versión corta", async () => {
    const r = await worker.fetch(new Request("https://x.test/pieces/p1?look_first=true", { headers: { accept: "text/markdown" } }), env, ctxVacio());
    expect(r.status).toBe(200);
    expect(await r.text()).not.toContain("SECRETO");
  });

  it("REST: freno de lectura 429 también con look_first", async () => {
    const negado = { limit: async () => ({ success: false }) } as unknown as RateLimit;
    env.RL_LECTURA = negado;
    const r = await worker.fetch(new Request("https://x.test/pieces/p1.json?look_first=true"), env, ctxVacio());
    expect(r.status).toBe(429);
  });
});

describe("logro Sharp eye", () => {
  const T0 = Date.UTC(2026, 10, 1);
  const base = (): DatosLogros => ({
    visitas: [], sellos: [], firmas: [], comentarios: [], piezas: new Map(), recorridos: new Map(), toursCompletados: [],
  });
  const ids = (d: DatosLogros) => evaluarLogros(d).map((l) => l.id);

  it("tiene nombre bilingüe", () => {
    expect(META_LOGROS["sharp-eye"].nombre).toEqual({ en: "Sharp eye", es: "Ojo fino" });
  });

  it("se gana con 3 retos de mirada, con la fecha del tercero; los de lectura no cuentan", () => {
    const d = base();
    d.sellos = [1, 2, 3, 4].map((i) => ({ pieza_id: "p" + i, reto: 1, t: T0 + i }));
    d.tiposReto = new Map([["p1#1", "mirada"], ["p2#1", "lectura"], ["p3#1", "mirada"], ["p4#1", "lectura"]]);
    expect(ids(d)).not.toContain("sharp-eye");
    d.tiposReto.set("p2#1", "mirada");
    const l = evaluarLogros(d).find((x) => x.id === "sharp-eye");
    expect(l?.obtenido_en).toBe(new Date(T0 + 3).toISOString());
  });

  it("sin tipos conocidos no se da", () => {
    const d = base();
    d.sellos = [1, 2, 3].map((i) => ({ pieza_id: "p" + i, reto: 1, t: T0 + i }));
    expect(ids(d)).not.toContain("sharp-eye");
  });

  it("cargarDatosLogros lee el tipo de la pieza pública de cada sello", async () => {
    const db = await crearDB();
    db.crudo.prepare("INSERT INTO visitantes(id,nombre,familia,primera,ultima) VALUES('v1','Ana','curl',1,1)").run();
    for (const [p, n] of [["p1", 1], ["p1", 2], ["p1", 3], ["hunt-2026-11-01", 1]] as const) {
      db.crudo.prepare("INSERT INTO sellos(visitante_id,pieza_id,reto,t) VALUES('v1',?1,?2,5)").run(p, n);
    }
    const e = envPrueba(db);
    e.ASSETS = {
      fetch: async (r: Request | string) => {
        const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
        const f: Record<string, unknown> = { "/pieces/p1.json": PIEZA, "/data/piezas.json": [{ id: "p1", titulo: PIEZA.titulo }] };
        return ruta in f ? new Response(JSON.stringify(f[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
    vaciarCache();
    const d = await cargarDatosLogros(e, new Contenido(e), "v1");
    expect(d.tiposReto?.get("p1#1")).toBe("lectura");
    expect(d.tiposReto?.get("p1#2")).toBe("mirada");
    expect(d.tiposReto?.has("hunt-2026-11-01#1")).toBe(false);
  });
});
