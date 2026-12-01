import { beforeEach, describe, expect, it } from "vitest";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { reiniciarLecturas } from "./identidad";
import { reiniciarLimites } from "./limites";
import { construirLlms } from "./llms";
import { manejarMcp } from "./mcp";
import type { Env } from "./tipos";

/**
 * Ronda de ora (journey 60021cce, 9-nov): ChatGPT siguió llms.txt al pie de la letra (cabeceras MCP-Protocol-Version
 * y Mcp-Method), no mandó params._meta y el 400 -32020 no le dijo qué faltaba. El error debe traer una petición
 * corregida que funcione tal cual, y la documentación debe nombrar la llave del _meta.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;
const META = "io.modelcontextprotocol/protocolVersion";
let env: Env;
const ctx = () => ({ waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext;

beforeEach(async () => {
  env = envPrueba(await crearDB());
  reiniciarLimites();
  reiniciarLecturas();
  vaciarCache();
});

const enviar = async (cuerpo: unknown, headers: Record<string, string>) => {
  const r = await manejarMcp(
    new Request("https://agentfieldtrip.com/mcp", { method: "POST", headers: { "cf-connecting-ip": "9.9.9.9", ...headers }, body: JSON.stringify(cuerpo) }),
    env,
    ctx(),
    new Contenido(env),
  );
  return { status: r.status, json: (await r.json()) as Rec };
};
const llamar = (cuerpo: unknown, cab: Record<string, string> = {}) => enviar(cuerpo, { "content-type": "application/json", ...cab });

/** Manda la petición de ejemplo que trae el error tal cual: solo sus cabeceras y su cuerpo. */
const reintentar = (data: Rec) => enviar(data.example.body, data.example.headers);

describe("MCP 2026-07-28: el error de cabeceras dice cómo arreglarlo", () => {
  it("cabecera sin _meta (lo que hizo ChatGPT): el ejemplo del error funciona tal cual", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe(-32020);
    expect(r.json.error.message).toContain(META);
    expect(r.json.error.data.example.body.params._meta[META]).toBe("2026-07-28");
    const otra = await reintentar(r.json.error.data);
    expect(otra.status).toBe(200);
    expect(otra.json.result.tools.length).toBeGreaterThan(0);
  });

  it("también dice la salida más fácil: sin la cabecera, la misma petición funciona", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" });
    expect(r.json.error.data.simplest).toMatch(/drop both the MCP-Protocol-Version header and params\._meta/i);
    expect((await llamar(cuerpo)).status).toBe(200);
  });

  it("_meta sin cabecera: el ejemplo trae las cabeceras que faltan", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo);
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe(-32020);
    expect(r.json.error.data.example.headers["MCP-Protocol-Version"]).toBe("2026-07-28");
    expect((await reintentar(r.json.error.data)).status).toBe(200);
  });

  it("falta Mcp-Method: el ejemplo lo trae con el método del cuerpo", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28" });
    expect(r.status).toBe(400);
    expect(r.json.error.data.example.headers["Mcp-Method"]).toBe("tools/list");
    expect((await reintentar(r.json.error.data)).status).toBe(200);
  });

  it("tools/call sin Mcp-Name (con _meta): cae en la rama de Mcp-Name y el ejemplo lo trae", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_tours", arguments: {}, _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call" });
    expect(r.status).toBe(400);
    expect(r.json.error.message).toContain("Mcp-Name");
    expect(r.json.error.data.example.headers["Mcp-Name"]).toBe("list_tours");
    expect((await reintentar(r.json.error.data)).status).toBe(200);
  });

  it("tools/call con nombre que no es ASCII: el ejemplo lo manda en Base64 y pasa las cabeceras", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "héroe", arguments: {}, _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call" });
    expect(r.json.error.data.example.headers["Mcp-Name"]).toMatch(/^=\?base64\?.+\?=$/);
    const otra = await reintentar(r.json.error.data);
    expect(otra.status).toBe(200);
    expect(otra.json.error.code).toBe(-32602);
  });

  it("Mcp-Method equivocado: el ejemplo trae el método del cuerpo", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "ping" });
    expect(r.status).toBe(400);
    expect((await reintentar(r.json.error.data)).status).toBe(200);
  });

  it("id inválido: el ejemplo usa un id válido y funciona", async () => {
    const cuerpo = { jsonrpc: "2.0", id: { a: 1 }, method: "tools/list" };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" });
    expect(r.json.error.data.example.body.id).toBe(1);
    const otra = await reintentar(r.json.error.data);
    expect(otra.json.result.tools.length).toBeGreaterThan(0);
  });

  it("con _meta en el cuerpo, «simplest» dice quitar también el _meta, y eso funciona", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 6, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo);
    expect(r.json.error.data.simplest).toContain("params._meta");
    expect((await llamar({ jsonrpc: "2.0", id: 6, method: "tools/list" })).status).toBe(200);
  });
});

describe("MCP: peticiones mal formadas no dan un ejemplo inútil ni un 500", () => {
  const cab = { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" };
  it("method que no es texto: 400 -32600, sin ejemplo", async () => {
    for (const method of [5, [[1]], null]) {
      const r = await llamar({ jsonrpc: "2.0", id: 1, method }, cab);
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe(-32600);
      expect(r.json.error.data).toBeUndefined();
    }
  });

  it("method con saltos de línea o sin ASCII: 400 -32600", async () => {
    for (const method of ["tools/list\r\nX-Evil: 1", "méthode"]) {
      const r = await llamar({ jsonrpc: "2.0", id: 1, method }, cab);
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe(-32600);
    }
  });

  it("method anidado miles de niveles: responde 400, no revienta", async () => {
    const hondo = "[".repeat(7950) + "]".repeat(7950);
    const r = await manejarMcp(
      new Request("https://agentfieldtrip.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "mcp-protocol-version": "2026-07-28" },
        body: `{"jsonrpc":"2.0","id":1,"method":${hondo}}`,
      }),
      env,
      ctx(),
      new Contenido(env),
    );
    expect(r.status).toBe(400);
  });

  it("params anidado miles de niveles sin _meta: 400 con ejemplo, no revienta al copiarlo", async () => {
    const hondo = "[".repeat(7900) + "]".repeat(7900);
    const r = await manejarMcp(
      new Request("https://agentfieldtrip.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
        body: `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"x":${hondo}}}`,
      }),
      env,
      ctx(),
      new Contenido(env),
    );
    expect(r.status).toBe(400);
    const j = (await r.json()) as Rec;
    expect(j.error.code).toBe(-32020);
    expect(j.error.data.example.body.params._meta[META]).toBe("2026-07-28");
  });

  it("params más hondo que 32 niveles no se copia al ejemplo (sin depender de cuánta pila quede)", async () => {
    const hondo = JSON.parse("[".repeat(100) + "]".repeat(100));
    const r = await llamar({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { x: hondo } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" });
    expect(r.status).toBe(400);
    expect(r.json.error.data.example.body.params.x).toBeUndefined();
    expect(r.json.error.data.note).toMatch(/too deeply nested/);
    const plano = await llamar({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { x: { a: [1, { b: 2 }] } } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" });
    expect(plano.json.error.data.example.body.params.x).toEqual({ a: [1, { b: 2 }] });
  });

  it("tools/call con params.name que no es texto en 2026-07-28: 400 -32602, sin bucle", async () => {
    const r = await llamar(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: 7, _meta: { [META]: "2026-07-28" } } },
      { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call" },
    );
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe(-32602);
  });

  it("tools/call con name que no es texto (sin 2026): el mensaje no repite el valor", async () => {
    const r = await llamar({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: [{}, {}] } });
    expect(r.json.error.code).toBe(-32602);
    expect(r.json.error.message).not.toContain("[object Object]");
  });

  it("sigue siendo estricto: una versión distinta en cabecera y _meta no pasa", async () => {
    const cuerpo = { jsonrpc: "2.0", id: 5, method: "tools/list", params: { _meta: { [META]: "2026-07-28" } } };
    const r = await llamar(cuerpo, { "mcp-protocol-version": "2025-11-25", "mcp-method": "tools/list" });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe(-32020);
  });
});

describe("llms.txt explica el _meta de 2026-07-28", () => {
  const t = construirLlms({ origen: "https://agentfieldtrip.com", hoy: "2026-11-10", abiertas: [], proximas: [] });
  it("nombra la llave exacta y da la salida sin cabecera", () => {
    expect(t).toContain(`"_meta": {"${META}": "2026-07-28"}`);
    expect(t).toMatch(/without an MCP-Protocol-Version header/i);
  });
});
