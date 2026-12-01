import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { leerPantalla, URI_PIEZA, URI_POSTAL } from "./mcp-apps";

/**
 * El JavaScript de las pantallas en una caja de Node que imita el iframe: un documento mínimo y un window.parent que
 * recibe los postMessage. Así se prueba el protocolo sin navegador (revisión de Codex, 10-nov).
 */
type Msg = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

class Nodo {
  textContent = "";
  hidden = false;
  src = "";
  alt = "";
  attrs: Record<string, string> = {};
  hijos: Nodo[] = [];
  onerror: (() => void) | null = null;
  escuchas: Record<string, () => void> = {};
  get firstChild() { return this.hijos[0] ?? null; }
  get children() { return this.hijos; }
  removeChild(n: Nodo) { this.hijos = this.hijos.filter((x) => x !== n); }
  appendChild(n: Nodo) { this.hijos.push(n); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  removeAttribute(k: string) { delete this.attrs[k]; if (k === "src") this.src = ""; }
  addEventListener(t: string, f: () => void) { this.escuchas[t] = f; }
}

function montar(uri: string) {
  const html = leerPantalla(uri)!.text;
  const script = /<script>([\s\S]*)<\/script>/.exec(html)![1];
  const ids = [...html.matchAll(/id="([a-z-]+)"/g)].map((m) => m[1]);
  const nodos: Record<string, Nodo> = Object.fromEntries(ids.map((i) => [i, new Nodo()]));
  for (const i of ids) if (new RegExp(`id="${i}"[^>]*hidden`).test(html)) nodos[i].hidden = true;
  const enviados: Msg[] = [];
  const padre = { postMessage: (m: Msg) => enviados.push(JSON.parse(JSON.stringify(m))) };
  let escucha: ((e: { source: unknown; data: unknown }) => void) | null = null;
  const window = { parent: padre, addEventListener: (_t: string, f: typeof escucha) => (escucha = f) };
  const raiz = new Nodo();
  const document = {
    getElementById: (i: string) => nodos[i],
    createElement: () => new Nodo(),
    documentElement: Object.assign(raiz, { lang: "en", scrollWidth: 600, scrollHeight: 400 }),
    body: new Nodo(),
  };
  runInNewContext(script, { window, document, URL, JSON, Promise, Array, String, Object, setTimeout });
  const recibir = (data: unknown, source: unknown = padre) => escucha!({ source, data });
  const esperar = () => new Promise((r) => setTimeout(r, 0));
  return { nodos, enviados, recibir, esperar };
}

const saludo = (v: ReturnType<typeof montar>, capacidades: Msg = { openLinks: {} }) =>
  v.recibir({ jsonrpc: "2.0", id: v.enviados[0].id, result: { protocolVersion: "2026-01-26", hostCapabilities: capacidades, hostContext: { theme: "dark", locale: "en-US" } } });

describe("pantallas de MCP Apps: protocolo y datos hostiles", () => {
  it("saluda primero (con su modo inline), no avisa tamaño antes del «listo» y solo dice «listo» si el anfitrión aceptó", async () => {
    const v = montar(URI_PIEZA);
    expect(v.enviados[0]).toMatchObject({ method: "ui/initialize", params: { protocolVersion: "2026-01-26", appCapabilities: { availableDisplayModes: ["inline"] } } });
    expect(v.enviados.some((m) => m.method === "ui/notifications/size-changed")).toBe(false);
    saludo(v);
    await v.esperar();
    expect(v.enviados.some((m) => m.method === "ui/notifications/initialized")).toBe(true);

    const r = montar(URI_PIEZA);
    r.recibir({ jsonrpc: "2.0", id: r.enviados[0].id, error: { code: -32602, message: "no" } });
    await r.esperar();
    expect(r.enviados.some((m) => m.method === "ui/notifications/initialized")).toBe(false);
    expect(r.nodos.espera.textContent).toMatch(/could not|no se pudo/i);
  });

  it("responde ping con {} y un método desconocido con -32601; ignora mensajes que no vienen del anfitrión", async () => {
    const v = montar(URI_POSTAL);
    saludo(v);
    await v.esperar();
    v.recibir({ jsonrpc: "2.0", id: 77, method: "ping" });
    v.recibir({ jsonrpc: "2.0", id: 78, method: "x/desconocido" });
    expect(v.enviados.find((m) => m.id === 77)).toMatchObject({ result: {} });
    expect(v.enviados.find((m) => m.id === 78)?.error?.code).toBe(-32601);
    const antes = v.enviados.length;
    v.recibir({ jsonrpc: "2.0", id: 79, method: "ping" }, { otro: true });
    expect(v.enviados.length).toBe(antes);
  });

  it("pinta como texto y con tope de trabajo aunque los datos sean hostiles", async () => {
    const v = montar(URI_PIEZA);
    saludo(v);
    await v.esperar();
    const disperso: unknown[] = [];
    disperso.length = 50_000_000; // un arreglo disperso enorme: no debe recorrerse entero
    const t0 = Date.now();
    v.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { id: "cma-1", titulo: { en: "<img src=x onerror=alert(1)>" }, imagen_url: "https://evil.example/x.jpg", retos: disperso } } });
    expect(Date.now() - t0).toBeLessThan(500);
    expect(v.nodos.titulo.textContent).toBe("<img src=x onerror=alert(1)>");
    // Imagen de un dominio no permitido: no se crea ningún <img>.
    expect(v.nodos.marco.hijos).toHaveLength(0);
    // Una imagen permitida sí, y un resultado que es lista (no objeto) cuenta como nada que mostrar.
    v.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { id: "cma-1", titulo: { en: "T" }, imagen_url: "https://openaccess-cdn.clevelandart.org/a.jpg" } } });
    expect(v.nodos.marco.hijos[0]?.src).toBe("https://openaccess-cdn.clevelandart.org/a.jpg");
    v.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: [1, 2, 3] } });
    expect(v.nodos.vista.hidden).toBe(true);
    expect(v.nodos.espera.textContent).toMatch(/nothing to show/i);
  });

  it("los recortes no parten un emoji", async () => {
    const v = montar(URI_PIEZA);
    saludo(v);
    await v.esperar();
    const largo = "😀".repeat(300);
    v.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { id: "cma-1", titulo: { en: largo } } } });
    const t = v.nodos.titulo.textContent;
    expect(Array.from(t).length).toBe(200);
    expect(t.endsWith("…")).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(t)).toBe(false);
  });

  it("el botón del museo solo aparece si el anfitrión puede abrir enlaces", async () => {
    const con = montar(URI_PIEZA);
    saludo(con);
    await con.esperar();
    con.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { id: "cma-100002", titulo: { en: "T" } } } });
    expect(con.nodos.abrir.hidden).toBe(false);
    const sin = montar(URI_PIEZA);
    saludo(sin, {});
    await sin.esperar();
    sin.recibir({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: { id: "cma-100002", titulo: { en: "T" } } } });
    expect(sin.nodos.abrir.hidden).toBe(true);
  });
});
