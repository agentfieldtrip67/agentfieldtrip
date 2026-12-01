import { existsSync, readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { reiniciarLimites } from "./limites";
import { HERRAMIENTAS, manejarMcp, type ServidorMcp } from "./mcp";
import { SERVIDOR_DOCS } from "./docs-mcp";
import { DOMINIOS_IMAGENES, MIME_APP, URI_PIEZA, URI_POSTAL } from "./mcp-apps";
import type { Env } from "./tipos";

/**
 * MCP Apps (SEP-1865, 10-nov-2026): la pieza y la postal como pantallas dentro del chat del anfitrión. ora (pregunta 9 y
 * mcp-app-registry, mcp-apps-ui-quality, mcp-view-domain, mcp-view-csp, mcp-resource-listing, mcp-resource-quality).
 */
type Rec = any; // eslint-disable-line @typescript-eslint/no-explicit-any

let env: Env;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
beforeEach(async () => {
  env = envPrueba(await crearDB());
  env.ASSETS = { fetch: async () => new Response("no", { status: 404 }) } as unknown as Env["ASSETS"];
  reiniciarLimites();
  vaciarCache();
});
const rpc = async (cuerpo: unknown, headers: Record<string, string> = {}, srv?: ServidorMcp) => {
  const r = await manejarMcp(
    new Request("https://agentfieldtrip.com/mcp", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "9.9.9.9", ...headers }, body: JSON.stringify(cuerpo) }),
    env, ctx, new Contenido(env), srv,
  );
  return (await r.json()) as Rec;
};
const ini = (srv?: ServidorMcp) => rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, {}, srv);
const leer = (uri: unknown) => rpc({ jsonrpc: "2.0", id: 2, method: "resources/read", params: { uri } }, { "mcp-protocol-version": "2025-06-18" });

describe("MCP Apps: la pieza y la postal como pantallas", () => {
  it("el MCP del museo anuncia recursos; el de documentación no", async () => {
    expect((await ini()).result.capabilities.resources).toBeDefined();
    expect((await ini(SERVIDOR_DOCS)).result.capabilities.resources).toBeUndefined();
    const d = await rpc({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "server/discover" });
    expect(d.result.capabilities.resources).toBeDefined();
  });

  it("resources/list trae las dos pantallas con su tipo", async () => {
    const r = await rpc({ jsonrpc: "2.0", id: 1, method: "resources/list" }, { "mcp-protocol-version": "2025-06-18" });
    const lista = r.result.resources as Rec[];
    expect(lista.map((x) => x.uri).sort()).toEqual([URI_PIEZA, URI_POSTAL].sort());
    for (const x of lista) {
      expect(x.mimeType).toBe("text/html;profile=mcp-app");
      expect(x.name.length).toBeGreaterThan(3);
      expect(x.description.length).toBeGreaterThan(30);
    }
  });

  it("resources/read devuelve HTML completo, con modo oscuro, sin secretos ni HTML armado con texto, y su CSP con dominios exactos", async () => {
    for (const uri of [URI_PIEZA, URI_POSTAL]) {
      const c = (await leer(uri)).result.contents[0] as Rec;
      expect(c.uri).toBe(uri);
      expect(c.mimeType).toBe(MIME_APP);
      const html = c.text as string;
      expect(html.startsWith("<!DOCTYPE html>"), uri).toBe(true);
      expect(html).toContain('<meta name="color-scheme" content="light dark">');
      expect(html.length).toBeLessThan(30_000);
      // Todo texto entra con textContent: nada que interprete HTML ni ejecute cadenas.
      for (const malo of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function"]) expect(html, `${uri}: ${malo}`).not.toContain(malo);
      expect(html).not.toMatch(/llave|secret|token|api[_-]?key/i);
      const csp = c._meta.ui.csp as Rec;
      expect(csp.resourceDomains).toEqual(DOMINIOS_IMAGENES);
      expect(csp.connectDomains).toBeUndefined();
      for (const d of csp.resourceDomains as string[]) {
        expect(d).toMatch(/^https:\/\/[a-z0-9.-]+$/);
        // Dentro del HTML solo el nombre del host (revisión limpia: ora busca URLs en el contenido y la raíz de esos
        // dominios no abre); la CSP del _meta sí lleva el origen completo.
        expect(html, `${uri} filtra imágenes con la misma lista`).toContain(`"${new URL(d).hostname}"`);
        // El museo sí va completo (arma el enlace del botón y su raíz abre); las demás raíces no abren (403/301).
        if (d !== "https://agentfieldtrip.com") expect(html).not.toContain(d);
      }
      // HTML válido: la imagen se crea solo cuando hay una (un <img> sin src es error para el validador del W3C).
      expect(html).not.toMatch(/<img\b/);
      // Protocolo de la especificación 2026-01-26.
      expect(html).toContain("ui/initialize");
      expect(html).toContain("ui/notifications/initialized");
      expect(html).toContain("ui/notifications/tool-result");
      // Una imagen que no carga se oculta (prueba en navegador: el ícono roto quedaba arriba de la postal).
      expect(html).toContain("img.onerror = function () { img.hidden = true; };");
    }
  });

  it("una pantalla que no existe da -32002 y un uri que no es texto da -32602", async () => {
    expect((await leer("ui://agent-field-trip/nope.html")).error.code).toBe(-32002);
    expect((await leer({ a: [[[1]]] })).error.code).toBe(-32602);
  });

  it("2026-07-28: resources/read exige Mcp-Name igual al uri, y lo que no existe da -32602 con data.uri", async () => {
    const SIN = "2026-07-28";
    const pedir = (uri: unknown, nombre?: string) =>
      rpc(
        { jsonrpc: "2.0", id: 3, method: "resources/read", params: { uri, _meta: { "io.modelcontextprotocol/protocolVersion": SIN } } },
        { "mcp-protocol-version": SIN, "mcp-method": "resources/read", ...(nombre ? { "mcp-name": nombre } : {}) },
      );
    expect((await pedir(URI_PIEZA, URI_PIEZA)).result.contents[0].uri).toBe(URI_PIEZA);
    expect((await pedir(URI_PIEZA, URI_POSTAL)).error.code).toBe(-32020);
    const sinNombre = await pedir(URI_PIEZA);
    expect(sinNombre.error.code).toBe(-32020);
    expect(sinNombre.error.data.example.headers["Mcp-Name"]).toBe(URI_PIEZA);
    const nope = "ui://agent-field-trip/nope.html";
    const falta = await pedir(nope, nope);
    expect(falta.error.code).toBe(-32602);
    expect(falta.error.data).toEqual({ uri: nope });
    expect((await pedir({ a: 1 }, "x")).error.code).toBe(-32602);
  });

  it("get_piece y get_postcard apuntan a su pantalla, y la pantalla existe", async () => {
    const r = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { "mcp-protocol-version": "2025-06-18" });
    const de = (n: string) => (r.result.tools as Rec[]).find((t) => t.name === n)?._meta?.ui?.resourceUri;
    expect(de("get_piece")).toBe(URI_PIEZA);
    expect(de("get_postcard")).toBe(URI_POSTAL);
    // La llave plana vieja también, como la escribe el SDK oficial para anfitriones anteriores (revisión limpia).
    expect((r.result.tools as Rec[]).find((t) => t.name === "get_piece")?._meta?.["ui/resourceUri"]).toBe(URI_PIEZA);
    expect(HERRAMIENTAS.filter((h) => (h as Rec)._meta?.ui).map((h) => h.name).sort()).toEqual(["get_piece", "get_postcard"]);
  });

  it.skipIf(!existsSync("public/pieces"))("cada imagen de las piezas viene de un dominio permitido en la pantalla", () => {
    const hosts = new Set<string>();
    for (const f of readdirSync("public/pieces").filter((x) => x.endsWith(".json"))) {
      const u = (JSON.parse(readFileSync(`public/pieces/${f}`, "utf8")) as { imagen_url?: string }).imagen_url;
      if (u) hosts.add(new URL(u).origin);
    }
    for (const h of hosts) expect(DOMINIOS_IMAGENES, h).toContain(h);
    // Lee ~4,800 archivos: con la batería completa en paralelo pasaba de los 5 s por omisión (10-nov).
  }, 30_000);
});
