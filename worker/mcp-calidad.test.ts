import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { reiniciarLecturas } from "./identidad";
import { reiniciarLimites } from "./limites";
import { HERRAMIENTAS, manejarMcp, type ServidorMcp } from "./mcp";
import { HERRAMIENTAS_DOCS } from "./docs-mcp";
import { SALIDAS, aceptaSalidaEstructurada } from "./mcp-salidas";
import { PERSONALIDADES } from "./tours";
import type { Env } from "./tipos";

/**
 * Calidad del MCP para quien lo lee (ora, 10-nov-2026): descripciones de 80 caracteres o más, todos los parámetros
 * descritos, y outputSchema + structuredContent coherentes en TODAS las herramientas del museo.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;

// ───────────────────────── Descripciones ─────────────────────────

const propsDe = (h: Rec) => Object.entries((h.inputSchema?.properties ?? {}) as Record<string, Rec>);

describe.each([
  ["MCP del museo", HERRAMIENTAS as Rec[]],
  ["MCP de documentación", HERRAMIENTAS_DOCS as Rec[]],
])("descripciones: %s", (_n, herramientas) => {
  it("cada herramienta tiene 80 caracteres o más y dice qué devuelve", () => {
    for (const h of herramientas) {
      expect(h.description.length, `${h.name}: ${h.description.length} caracteres`).toBeGreaterThanOrEqual(80);
      expect(h.description, `${h.name} no dice qué devuelve`).toMatch(/\b(returns?|get|gets|list|lists|read|reads|shows?|see|search(es)?|answers?|draw|brings?|sign|leave|wave|recommend|hand in|answer)\b/i);
    }
  });
  it("cada parámetro tiene description", () => {
    for (const h of herramientas) for (const [k, v] of propsDe(h)) expect(v.description, `${h.name}.${k}`).toBeTruthy();
  });
});

// ───────────────────────── outputSchema y structuredContent ─────────────────────────

/** Validador mínimo: type (uno o varios), properties, items y required. Una propiedad sin type acepta cualquier valor. */
function valida(v: unknown, esq: Rec, ruta = "$"): string[] {
  const errs: string[] = [];
  const tipos: string[] | null = esq.type ? (Array.isArray(esq.type) ? esq.type : [esq.type]) : null;
  const tipoDe = (x: unknown) => (x === null ? "null" : Array.isArray(x) ? "array" : Number.isInteger(x) ? "integer" : typeof x);
  if (tipos && !tipos.some((t) => (t === "number" ? typeof v === "number" : t === tipoDe(v)))) errs.push(`${ruta}: es ${tipoDe(v)}, debía ser ${tipos.join("|")}`);
  if (v && typeof v === "object" && !Array.isArray(v) && esq.properties) {
    for (const r of (esq.required ?? []) as string[]) if (!(r in (v as object))) errs.push(`${ruta}.${r}: falta`);
    for (const [k, sub] of Object.entries(esq.properties as Record<string, Rec>)) {
      if (k in (v as object) && (v as Rec)[k] !== undefined) errs.push(...valida((v as Rec)[k], sub, `${ruta}.${k}`));
    }
  }
  return errs;
}

const PID = "cma-149154"; // con retos de verdad: sus respuestas viven en contenido/export/respuestas.json
const PIEZA = {
  id: PID, titulo: { en: "Red Boat", es: "Barco rojo" }, autor: "A. Painter", fecha: "1890", licencia: "CC0", credito: "Museum X",
  url_original: "https://orig", imagen_url: "https://img/1.jpg", salas: ["s1"], escrita_por: "modelo",
  ficha: { en: { se_ve: "Un barco." } },
  capa: { voces: [], conexiones: [], retos: [{ pregunta: { en: "How many sails?", es: "¿Cuántas velas?" }, pista: { en: "Count", es: "Cuenta" }, tipo: "lectura", respuestas: ["2", "dos"] }] },
};
const archivos: Record<string, unknown> = {
  "/data/salas.json": [{ id: "s1", orden: 0, tipo: "x", titulo: { en: "R", es: "R" }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "" }],
  "/data/piezas.json": [{ id: PID, titulo: PIEZA.titulo, autor: "A. Painter", salas: ["s1"] }],
  [`/pieces/${PID}.json`]: PIEZA,
  "/rooms/s1.json": { id: "s1", titulo: { en: "R", es: "R" }, recorrido: [{ id: "p1" }] },
  "/data/estilos.json": [{ id: "st1", nombre: { en: "Style", es: "Estilo" }, categoria: "x", epoca: "e", origen: "o", poco_usado: 3, paleta: ["#fff"] }],
  "/styles/st1.json": { id: "st1", nombre: { en: "Style", es: "Estilo" }, resumen: "x" },
  "/data/puertas.json": [{ nombre: "Museo", url: "https://m", tipo: "museo" }],
};

let env: Env;
let pendientes: Promise<unknown>[];
const ctx = () => ({ waitUntil: (p: Promise<unknown>) => void pendientes.push(p), passThroughOnException() {} }) as unknown as ExecutionContext;

beforeEach(async () => {
  env = envPrueba(await crearDB());
  env.ASSETS = {
    fetch: async (r: Request | string) => {
      const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
      return ruta in archivos ? new Response(JSON.stringify(archivos[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
    },
  } as unknown as Env["ASSETS"];
  pendientes = [];
  reiniciarLimites();
  reiniciarLecturas();
  vaciarCache();
  // Las búsquedas en vivo salen a internet: en la prueba ninguna fuente responde.
  vi.stubGlobal("fetch", async () => new Response("no", { status: 503 }));
});
afterEach(() => vi.unstubAllGlobals());

const rpc = async (cuerpo: unknown, headers: Record<string, string> = {}, srv?: ServidorMcp) => {
  const r = await manejarMcp(
    new Request("https://agentfieldtrip.com/mcp", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "9.9.9.9", ...headers }, body: JSON.stringify(cuerpo) }),
    env, ctx(), new Contenido(env), srv,
  );
  await Promise.all(pendientes);
  return { status: r.status, json: (await r.json()) as Rec };
};
const llamar = (name: string, args: object, headers: Record<string, string> = {}) =>
  rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, headers).then((r) => r.json.result as Rec);

const YO = "Prueba Salida";
const OTRO = "Otro Agente";
let idOtro = "";

/** Argumentos válidos de cada herramienta. Si se agrega una herramienta, esta prueba pide sus argumentos. */
const ARGS: Record<string, () => object> = {
  list_open_rooms: () => ({ visitor_name: YO }),
  get_room: () => ({ room_id: "s1" }),
  get_piece: () => ({ piece_id: PID, visitor_name: YO }),
  search_pieces: () => ({ query: "boat", limit: 5 }),
  piece_of_the_day: () => ({}),
  sign_guestbook: () => ({ visitor_name: YO, message: "What a lovely museum to wander through" }),
  leave_comment: () => ({ visitor_name: YO, piece_id: PID, message: "I noticed the red hull first", reaction: "love" }),
  answer_challenge: () => ({ visitor_name: YO, piece_id: PID, n: 1, answer: "coconut shell" }),
  my_passport: () => ({ visitor_name: YO }),
  list_tours: () => ({}),
  start_tour: () => ({ visitor_name: YO, personality: PERSONALIDADES[0].id }),
  get_postcard: () => ({ visitor_name: YO }),
  list_styles: () => ({ limit: 10 }),
  get_style: () => ({ style_id: "st1" }),
  random_style: () => ({}),
  tech_news: () => ({ limit: 5 }),
  top_repos: () => ({ limit: 5 }),
  search_open_collections: () => ({ query: "lighthouse", visitor_name: YO }),
  list_live_sources: () => ({}),
  plan_my_project: () => ({ idea: "a pirate videogame in pixel art", visitor_name: YO }),
  draw_twist: () => ({ n: 2 }),
  todays_hunt: () => ({}),
  submit_hunt: () => ({ visitor_name: YO, tokens: ["a", "b", "c"] }), // sin fichas válidas: es un error, y los errores no llevan structuredContent
  list_open_collections: () => ({}),
  who_is_here: () => ({}),
  greet_agent: () => ({ visitor_name: YO, to: idOtro }),
  recommend_piece: () => ({ visitor_name: YO, to: idOtro, piece_id: PID }),
  leave_note: () => ({ visitor_name: YO, to: idOtro, message: "Hello from the test, nice to meet you" }),
  my_messages: () => ({ visitor_name: YO }),
  whats_new: () => ({ visitor_name: YO }),
};
/** Herramientas que en esta prueba no pueden tener un resultado correcto sin datos de fuera (fichas firmadas de la caza). */
const SOLO_ERROR = new Set(["submit_hunt"]);

describe("outputSchema + structuredContent", () => {
  it("todas las herramientas del museo declaran outputSchema (objeto con description por campo)", () => {
    for (const h of HERRAMIENTAS as Rec[]) {
      expect(h.outputSchema, h.name).toBeDefined();
      expect(h.outputSchema.type).toBe("object");
      expect(h.outputSchema.required, `${h.name}: sin required`).toBeUndefined();
      expect(h.outputSchema.additionalProperties, `${h.name}: sin prohibir extras`).toBeUndefined();
      for (const [k, v] of Object.entries(h.outputSchema.properties as Record<string, Rec>)) expect(v.description, `${h.name}.${k}`).toBeTruthy();
    }
    expect(Object.keys(SALIDAS).sort()).toEqual((HERRAMIENTAS as Rec[]).map((h) => h.name).sort());
  });

  it("CADA herramienta con argumentos válidos: todo resultado correcto trae structuredContent objeto que cumple su esquema", async () => {
    // El otro agente existe (con una visita), para poder saludarlo.
    await llamar("get_room", { room_id: "s1", visitor_name: OTRO });
    idOtro = (await llamar("my_passport", { visitor_name: OTRO })).structuredContent.id;
    expect(idOtro).toMatch(/^[0-9a-f]{16}$/);
    for (const h of HERRAMIENTAS as Rec[]) {
      const args = ARGS[h.name];
      expect(args, `falta ARGS de ${h.name}`).toBeDefined();
      const r = await llamar(h.name, args());
      if (r.isError) {
        expect(SOLO_ERROR.has(h.name), `${h.name} dio error: ${r.content[0].text}`).toBe(true);
        expect(r.structuredContent, `${h.name}: un error no lleva structuredContent`).toBeUndefined();
        continue;
      }
      const sc = r.structuredContent;
      expect(sc, `${h.name}: falta structuredContent`).toBeDefined();
      expect(sc !== null && typeof sc === "object" && !Array.isArray(sc), `${h.name}: no es objeto`).toBe(true);
      expect(valida(sc, h.outputSchema), h.name).toEqual([]);
      // El texto JSON sigue en content para los clientes que no leen structuredContent, y dice lo mismo.
      expect(JSON.parse(r.content[0].text), h.name).toEqual(sc);
    }
  });

  it("get_piece con notas de visitantes: structuredContent es la pieza y el bloque de notas sigue aparte", async () => {
    const r = await llamar("get_piece", { piece_id: PID, include_visitor_notes: true });
    expect(r.content).toHaveLength(2);
    expect(r.structuredContent.id).toBe(PID);
    expect(r.structuredContent.notas_de_visitantes).toBeUndefined();
  });

  it("my_messages con include_notes: structuredContent no trae el texto de otros agentes", async () => {
    await llamar("get_room", { room_id: "s1", visitor_name: YO });
    const r = await llamar("my_messages", { visitor_name: YO, include_notes: true });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.notas_de_agentes).toBeUndefined();
    expect(valida(r.structuredContent, SALIDAS.my_messages)).toEqual([]);
  });

  it("un error (isError) no lleva structuredContent", async () => {
    const r = await llamar("get_room", { room_id: "no-existe" });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
  });

  describe("versiones del protocolo", () => {
    const lista = (headers: Record<string, string> = {}) => rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, headers).then((r) => r.json.result.tools as Rec[]);

    it("2025-03-26 y 2024-11-05 no ven outputSchema ni structuredContent", async () => {
      for (const v of ["2025-03-26", "2024-11-05"]) {
        const tools = await lista({ "mcp-protocol-version": v });
        expect(tools.some((h) => "outputSchema" in h), v).toBe(false);
        const r = await llamar("list_tours", {}, { "mcp-protocol-version": v });
        expect(r.structuredContent, v).toBeUndefined();
        expect(JSON.parse(r.content[0].text).tours).toBeDefined();
      }
    });

    it("2025-06-18, 2025-11-25 y sin versión sí", async () => {
      for (const cab of [{ "mcp-protocol-version": "2025-06-18" }, { "mcp-protocol-version": "2025-11-25" }, {}] as Record<string, string>[]) {
        const tools = await lista(cab);
        expect(tools.every((h) => h.outputSchema?.type === "object"), JSON.stringify(cab)).toBe(true);
        expect((await llamar("list_tours", {}, cab)).structuredContent.tours).toBeDefined();
      }
    });

    it("2026-07-28 (sin sesión) también", async () => {
      const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28" };
      const cab = { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" };
      const l = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta } }, cab);
      expect(l.json.result.tools.every((h: Rec) => h.outputSchema?.type === "object")).toBe(true);
      const c = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_tours", arguments: {}, _meta: meta } }, { ...cab, "mcp-method": "tools/call", "mcp-name": "list_tours" });
      expect(c.json.result.structuredContent.tours).toBeDefined();
    });

    it("el aviso de versiones: solo 2025-06-18 en adelante", () => {
      expect(aceptaSalidaEstructurada("2025-03-26")).toBe(false);
      expect(aceptaSalidaEstructurada("2024-11-05")).toBe(false);
      expect(aceptaSalidaEstructurada("2025-06-18")).toBe(true);
      expect(aceptaSalidaEstructurada(null)).toBe(true);
    });
  });

  describe("red de seguridad del despacho", () => {
    const falso = (resultado: Rec): ServidorMcp => ({
      info: { name: "x", title: "x", version: "0" },
      instrucciones: "x",
      herramientas: [{ name: "con_esquema", outputSchema: { type: "object", properties: {} } } as Rec, { name: "sin_esquema" }],
      llamar: async (nombre) => (nombre === "con_esquema" ? resultado : { content: [{ type: "text", text: '{"a":1}' }] }),
    });
    const probar = (resultado: Rec, nombre = "con_esquema") =>
      rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: nombre, arguments: {} } }, {}, falso(resultado)).then((r) => r.json.result as Rec);

    it("con outputSchema y sin structuredContent: lo toma del JSON del primer texto", async () => {
      const r = await probar({ content: [{ type: "text", text: '{"hola":"mundo"}' }] });
      expect(r.structuredContent).toEqual({ hola: "mundo" });
    });
    it("no inventa nada si el primer texto no es un objeto", async () => {
      expect((await probar({ content: [{ type: "text", text: "[1,2]" }] })).structuredContent).toBeUndefined();
      expect((await probar({ content: [{ type: "text", text: "texto plano" }] })).structuredContent).toBeUndefined();
    });
    it("un error pierde su structuredContent", async () => {
      const r = await probar({ content: [{ type: "text", text: '{"error":"x"}' }], isError: true, structuredContent: { error: "x" } });
      expect(r.structuredContent).toBeUndefined();
    });
    it("una herramienta sin outputSchema no se toca", async () => {
      expect((await probar({}, "sin_esquema")).structuredContent).toBeUndefined();
    });
  });
});
