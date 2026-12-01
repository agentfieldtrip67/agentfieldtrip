import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import worker from "./app";
import { urlCanonica } from "./canonico";
import { crearDB, envPrueba } from "./d1-prueba";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const W = "https://www.agentfieldtrip.com";
const O = "https://agentfieldtrip.com";

describe("urlCanonica: www → dominio sin www", () => {
  it("páginas con su ruta y su consulta", () => {
    expect(urlCanonica(new URL(`${W}/rooms/the-art-of-silence`))?.href).toBe(`${O}/rooms/the-art-of-silence`);
    expect(urlCanonica(new URL(`${W}/pieces/cma-1?room=the-moon-watches-us`))?.href).toBe(`${O}/pieces/cma-1?room=the-moon-watches-us`);
    expect(urlCanonica(new URL(`${W}/`))?.href).toBe(`${O}/`);
    expect(urlCanonica(new URL(`http://www.agentfieldtrip.com/about`))?.href).toBe(`${O}/about`);
  });

  it("nunca manda fuera del sitio, aunque la ruta parezca otro servidor", () => {
    // Con extensión («.com») no se redirige; sin ella se redirige, siempre al mismo sitio.
    for (const ruta of ["//evil.com", "//evil.com/x?y=1", "/%2F%2Fevil.com", "/\\evil.com", "//localhost/x", "//evil/x?y=1", "/%2F%2Fevil", "/\\evil"]) {
      const c = urlCanonica(new URL(`${W}${ruta}`));
      if (c) expect(`${c.protocol}//${c.host}`, ruta).toBe("https://agentfieldtrip.com");
    }
    expect(urlCanonica(new URL(`${W}//evil/x?y=1`))?.href).toBe(`${O}//evil/x?y=1`);
  });

  it("la API, el MCP, el descubrimiento y lo que tiene extensión se quedan en www (un cliente que no sigue redirecciones no se rompe)", () => {
    for (const ruta of [
      "/api/v1/rooms", "/api/v1/guestbook", "/mcp", "/mcp/server-card", "/.well-known/ai-catalog.json", "/a2a",
      "/llms.txt", "/rooms/llms.txt", "/auth.md", "/index.md", "/feed.xml", "/sitemap.xml",
      "/rooms/the-art-of-silence.json", "/rooms/the-art-of-silence.md", "/pieces/cma-1.json", "/pieces/cma-1.md",
      "/postcard/0123456789abcdef.svg", "/avatar/abc.svg",
    ]) {
      expect(urlCanonica(new URL(`${W}${ruta}`)), ruta).toBeNull();
    }
  });

  it("el dominio sin www y otros hosts (local, workers.dev) no se tocan", () => {
    for (const base of [O, "http://localhost:3000", "https://agent-field-trip.example.workers.dev"]) {
      expect(urlCanonica(new URL(`${base}/rooms/x`)), base).toBeNull();
    }
  });
});

describe("el Worker manda 301 de www al dominio sin www", () => {
  const pedir = async (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), envPrueba(await crearDB()), ctx);

  it("GET y HEAD de una página", async () => {
    for (const method of ["GET", "HEAD"]) {
      const r = await pedir(`${W}/rooms/the-art-of-silence?x=1`, { method });
      expect(r.status, method).toBe(301);
      expect(r.headers.get("location"), method).toBe(`${O}/rooms/the-art-of-silence?x=1`);
      expect(r.headers.get("cache-control"), method).toMatch(/max-age=\d+/);
    }
  });

  it("una dirección vieja en español llega en un solo salto a la nueva sin www", async () => {
    const r = await pedir(`${W}/rooms/la-mesa-esta-servida`);
    expect(r.status).toBe(301);
    expect(r.headers.get("location")).toBe(`${O}/rooms/the-table-is-set`);
  });

  it("POST no se redirige (el MCP en www sigue contestando)", async () => {
    const r = await pedir(`${W}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
    expect(r.status).not.toBe(301);
    expect(r.status).not.toBe(308);
  });

  it("la API por GET en www no se redirige", async () => {
    const r = await pedir(`${W}/api/v1/now`);
    expect(r.headers.get("location")).toBeNull();
  });

  it("el dominio sin www no se redirige", async () => {
    const r = await pedir(`${O}/rooms/the-art-of-silence`);
    expect(r.status).not.toBe(301);
  });
});

describe("cada página pasa por el Worker, si no www la serviría directo del CDN sin redirigir", () => {
  const conf = readFileSync("wrangler.jsonc", "utf8");
  const bloque = conf.slice(conf.indexOf('"run_worker_first"'));
  const patrones = [...bloque.slice(0, bloque.indexOf("]")).matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
  // «/x/*» no cubre «/x» (por eso wrangler.jsonc lista las dos, como «/rooms» y «/rooms/*»).
  const cubre = (ruta: string) => patrones.some((p) => (p.endsWith("/*") ? ruta.startsWith(p.slice(0, -1)) : ruta === p));
  // Llevan noindex y no se buscan en Google: da igual que www las sirva. «/agent» ya no está aquí: se comparte (pasaporte)
  // y está en run_worker_first.
  const SIN_INDICE = ["/admin", "/coming-soon"];

  /** Rutas de las páginas de src/app (cada page.tsx); un segmento [id] se vuelve «x». */
  function paginas(dir = "src/app", base = ""): string[] {
    const fuera: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name === "page.tsx") fuera.push(base || "/");
      if (e.isDirectory()) fuera.push(...paginas(`${dir}/${e.name}`, `${base}/${e.name.replace(/^\[.*\]$/, "x")}`));
    }
    return fuera;
  }

  it("todas las páginas de src/app que se indexan", () => {
    const rutas = paginas().filter((r) => !SIN_INDICE.some((s) => r === s || r.startsWith(`${s}/`)));
    expect(rutas.length).toBeGreaterThan(20);
    for (const ruta of rutas) expect(cubre(ruta), ruta).toBe(true);
  });

  it("/agent (pasaporte del agente) también pasa por el Worker", () => {
    expect(cubre("/agent")).toBe(true);
  });

  it("las fijas y las legales de src/app/sitemap.ts", () => {
    const fuente = readFileSync("src/app/sitemap.ts", "utf8");
    const fijas = [...(fuente.match(/const fijas = \[([^\]]*)\]/)?.[1] ?? "").matchAll(/'([^']*)'/g)].map((m) => m[1] || "/");
    expect(fijas.length).toBeGreaterThan(10);
    for (const ruta of [...fijas, "/legal", "/legal/terms"]) expect(cubre(ruta), ruta).toBe(true);
  });
});
