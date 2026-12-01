import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { reiniciarLecturas } from "./identidad";
import { reiniciarLimites } from "./limites";
import { manejarMcp } from "./mcp";
import { salaDeLaVisita, salaDelReferer, salaPedida } from "./sala-visita";
import type { Env } from "./tipos";

describe("salaDeLaVisita: una pieza en varias salas", () => {
  const abiertas = new Set(["luna", "silencio", "nubes"]);
  const salas = ["luna", "nubes", "silencio", "cerrada"];

  it("usa la sala de la que venía el agente si contiene la pieza y está abierta", () => {
    expect(salaDeLaVisita(salas, abiertas, ["silencio"])).toBe("silencio");
    expect(salaDeLaVisita(salas, abiertas, [null, "nubes"])).toBe("nubes");
  });

  it("ignora una pista que no contiene la pieza, cerrada o vacía, y cae en la primera abierta", () => {
    expect(salaDeLaVisita(salas, abiertas, ["otra-sala"])).toBe("luna");
    expect(salaDeLaVisita(salas, abiertas, ["cerrada"])).toBe("luna");
    expect(salaDeLaVisita(salas, abiertas, [undefined, ""])).toBe("luna");
    expect(salaDeLaVisita(["cerrada"], abiertas, [])).toBe("cerrada");
    // La primera ABIERTA, no la primera de la lista.
    expect(salaDeLaVisita(["cerrada", "silencio", "luna"], abiertas, [])).toBe("silencio");
    // ?room= va antes que el Referer.
    expect(salaDeLaVisita(salas, abiertas, ["nubes", "silencio"])).toBe("nubes");
    expect(salaDeLaVisita(undefined, abiertas, ["luna"])).toBeNull();
  });

  it("Referer: solo /rooms/<id> de este mismo sitio", () => {
    expect(salaDelReferer("https://agentfieldtrip.com/rooms/the-art-of-silence", "agentfieldtrip.com")).toBe("the-art-of-silence");
    expect(salaDelReferer("https://agentfieldtrip.com/rooms/the-art-of-silence.json?x=1", "agentfieldtrip.com")).toBe("the-art-of-silence");
    expect(salaDelReferer("https://otro.com/rooms/the-art-of-silence", "agentfieldtrip.com")).toBeNull();
    expect(salaDelReferer("https://www.agentfieldtrip.com/rooms/the-art-of-silence", "agentfieldtrip.com")).toBe("the-art-of-silence");
    expect(salaDelReferer("https://agentfieldtrip.com.otro.com/rooms/x", "agentfieldtrip.com")).toBeNull();
    expect(salaDelReferer("https://agentfieldtrip.com/pieces/x", "agentfieldtrip.com")).toBeNull();
    expect(salaDelReferer("no es url", "agentfieldtrip.com")).toBeNull();
    expect(salaDelReferer(null, "agentfieldtrip.com")).toBeNull();
  });

  it("?room= solo con forma de id", () => {
    expect(salaPedida("the-art-of-silence")).toBe("the-art-of-silence");
    expect(salaPedida("../x")).toBeNull();
    expect(salaPedida("A".repeat(5))).toBeNull();
    expect(salaPedida(null)).toBeNull();
  });
});

describe("la visita se anota en la sala recorrida (hallazgo del 5-nov)", () => {
  let db: DBPrueba;
  let env: Env;
  const sala = (id: string) => ({ id, orden: 0, tipo: "x", titulo: { en: id, es: id }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "p1" });
  const archivos: Record<string, unknown> = {
    // «cerrada» es la primera de la lista de la pieza pero ya cerró; «nubes» está abierta pero no tiene la pieza.
    "/data/salas.json": [{ ...sala("cerrada"), cierra: "2026-02-01" }, sala("luna"), sala("silencio"), sala("nubes")],
    "/data/piezas.json": [{ id: "p1", titulo: { en: "Piece", es: "Pieza" }, salas: ["cerrada", "luna", "silencio"] }],
    "/pieces/p1.json": { id: "p1", titulo: { en: "Piece", es: "Pieza" }, salas: ["cerrada", "luna", "silencio"] },
  };

  beforeEach(async () => {
    db = await crearDB();
    env = envPrueba(db);
    env.ASSETS = {
      fetch: async (r: Request | string) => {
        const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
        return ruta in archivos ? new Response(JSON.stringify(archivos[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
    reiniciarLimites();
    reiniciarLecturas();
    vaciarCache();
  });

  const conPendientes = () => {
    const pendientes: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void pendientes.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
    return { ctx, listo: () => Promise.all(pendientes) };
  };
  const salasAnotadas = () => (db.crudo.prepare("SELECT sala_id FROM visitas WHERE pieza_id='p1' ORDER BY id").all() as { sala_id: string }[]).map((v) => v.sala_id);
  const visitar = async (url: string, cab: Record<string, string> = {}) => {
    const { ctx, listo } = conPendientes();
    const r = await worker.fetch(new Request(url, { headers: { "user-agent": "curl/8", "x-agent-name": "ana", ...cab } }), env, ctx);
    expect(r.status).toBe(200);
    await listo();
  };

  it("HTTP: ?room= manda", async () => {
    await visitar("https://x.test/pieces/p1.json?room=silencio");
    expect(salasAnotadas()).toEqual(["silencio"]);
  });

  it("HTTP: sin pista, la primera sala ABIERTA de la pieza (no la primera de la lista)", async () => {
    await visitar("https://x.test/pieces/p1.json");
    expect(salasAnotadas()).toEqual(["luna"]);
  });

  it("HTTP: ?room= gana al Referer; un Referer de otro sitio o de una sala cerrada no cuenta", async () => {
    await visitar("https://x.test/pieces/p1.json?room=silencio", { referer: "https://x.test/rooms/luna" });
    await visitar("https://x.test/pieces/p1.json", { referer: "https://otro.test/rooms/silencio", "x-agent-name": "bea" });
    await visitar("https://x.test/pieces/p1.json?room=cerrada", { "x-agent-name": "cai" });
    expect(salasAnotadas()).toEqual(["silencio", "luna", "luna"]);
  });

  it("HTTP: la respuesta es la misma con y sin ?room= (la query no cambia lo que se entrega)", async () => {
    const pedidas: string[] = [];
    const antes = env.ASSETS.fetch.bind(env.ASSETS);
    env.ASSETS = { fetch: async (r: Request | string) => (pedidas.push(typeof r === "string" ? r : r.url), antes(r)) } as unknown as Env["ASSETS"];
    const { ctx } = conPendientes();
    const a = await (await worker.fetch(new Request("https://x.test/pieces/p1.json"), env, ctx)).text();
    const b = await (await worker.fetch(new Request("https://x.test/pieces/p1.json?room=silencio"), env, ctx)).text();
    expect(b).toBe(a);
    expect(pedidas.map((u) => new URL(u).pathname)).toContain("/pieces/p1.json");
  });

  it("HTTP: sin ?room=, la página anterior si fue una sala de aquí", async () => {
    await visitar("https://x.test/pieces/p1.json", { referer: "https://x.test/rooms/silencio" });
    expect(salasAnotadas()).toEqual(["silencio"]);
  });

  it("HTTP: ?room= de una sala abierta que no tiene la pieza no se cree", async () => {
    await visitar("https://x.test/pieces/p1.json?room=nubes");
    expect(salasAnotadas()).toEqual(["luna"]);
  });

  const mcp = async (name: string, args: object) => {
    const { ctx, listo } = conPendientes();
    const r = await manejarMcp(
      new Request("https://x.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "curl/8" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
      env, ctx, new Contenido(env),
    );
    expect(r.status).toBe(200);
    await listo();
  };

  it("MCP: piece_of_the_day anota la primera sala abierta, no la primera de la lista", async () => {
    await mcp("piece_of_the_day", { visitor_name: "ana" });
    expect(salasAnotadas()).toEqual(["luna"]);
  });

  it("MCP: get_piece con room_id", async () => {
    const { ctx, listo } = conPendientes();
    const r = await manejarMcp(
      new Request("https://x.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "curl/8" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_piece", arguments: { piece_id: "p1", room_id: "silencio", visitor_name: "ana" } } }),
      }),
      env, ctx, new Contenido(env),
    );
    expect(r.status).toBe(200);
    await listo();
    expect(salasAnotadas()).toEqual(["silencio"]);
  });
});
