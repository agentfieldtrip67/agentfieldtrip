import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { filtrarSitemap } from "./sitemap";
import type { Env } from "./tipos";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

const url = (loc: string, extra = "") => `<url>\n<loc>${loc}</loc>\n${extra}<changefreq>monthly</changefreq>\n</url>\n`;
const XML =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  url("https://agentfieldtrip.com") +
  url("https://agentfieldtrip.com/rooms/abierta", "<lastmod>2026-11-02</lastmod>\n") +
  url("https://agentfieldtrip.com/rooms/archivada", "<lastmod>2026-10-01</lastmod>\n") +
  url("https://agentfieldtrip.com/rooms/futura", "<lastmod>2026-11-30</lastmod>\n") +
  url("https://agentfieldtrip.com/styles/futura") +
  url("https://agentfieldtrip.com/pieces/cma-1") +
  `</urlset>\n`;

describe("filtrarSitemap", () => {
  it("quita solo las salas próximas; estilos y piezas con el mismo nombre se quedan", () => {
    const r = filtrarSitemap(XML, new Set(["futura"]));
    expect(r).not.toContain("/rooms/futura<");
    expect(r).toContain("/rooms/abierta<");
    expect(r).toContain("/rooms/archivada<");
    expect(r).toContain("/styles/futura<");
    expect(r).toContain("/pieces/cma-1<");
    expect(r.startsWith('<?xml version="1.0"')).toBe(true);
    expect(r.trimEnd().endsWith("</urlset>")).toBe(true);
    expect(r.match(/<url>/g)).toHaveLength(5);
  });

  it("sin salas próximas devuelve lo mismo", () => {
    expect(filtrarSitemap(XML, new Set())).toBe(XML);
  });

  it("un id que es prefijo de otro no se lleva al otro", () => {
    const xml = XML.replace("/rooms/futura<", "/rooms/futura-lejana<");
    expect(filtrarSitemap(xml, new Set(["futura"]))).toContain("/rooms/futura-lejana<");
  });
});

describe("/sitemap.xml lo arma el Worker con las salas abiertas de hoy", () => {
  const sala = (id: string, abre: string, cierra: string) => ({ id, orden: 0, tipo: "x", titulo: { en: id, es: id }, premisa: { en: "p", es: "p" }, cartel: "", abre, cierra, n: 1, portada: "p1" });
  let env: Env;
  let pedidas: string[];

  beforeEach(async () => {
    vaciarCache();
    pedidas = [];
    env = envPrueba(await crearDB());
    env.ASSETS = {
      fetch: async (r: Request | string) => {
        const req = typeof r === "string" ? new Request(r) : r;
        const ruta = new URL(req.url).pathname;
        pedidas.push(`${req.method} ${ruta} ${req.headers.get("if-none-match") ?? ""}`.trim());
        if (ruta === "/sitemap.xml") return new Response(XML, { headers: { "content-type": "application/xml" } });
        if (ruta === "/data/salas.json") {
          // Hoy (UTC) siempre queda entre abre y cierra de «abierta»; «futura» abre dentro de 21 días.
          const hoy = new Date();
          const dia = (d: number) => new Date(hoy.getTime() + d * 864e5).toISOString().slice(0, 10);
          return Response.json([sala("abierta", dia(-7), dia(21)), sala("archivada", dia(-60), dia(-30)), sala("futura", dia(21), dia(49))]);
        }
        return new Response("no", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
  });

  it("no lista la sala que todavía no abre (esa enseña «próximamente» con noindex)", async () => {
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml"), env, ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("xml");
    expect(r.headers.get("cache-control")).toMatch(/max-age=\d+/);
    const xml = await r.text();
    expect(xml).toContain("/rooms/abierta<");
    expect(xml).toContain("/rooms/archivada<");
    expect(xml).not.toContain("/rooms/futura<");
  });

  it("pide el archivo sin condicionales: un 304 del CDN no deja el sitemap vacío", async () => {
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml", { headers: { "if-none-match": '"abc"' } }), env, ctx);
    expect(r.status).toBe(200);
    expect(pedidas).toContain("GET /sitemap.xml");
  });

  it("HEAD contesta sin cuerpo", async () => {
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml", { method: "HEAD" }), env, ctx);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("");
  });

  it("si falla la lectura de las salas, sale completo pero sin caché (no se queda una hora así)", async () => {
    const original = env.ASSETS;
    env.ASSETS = {
      fetch: async (r: Request | string) => {
        const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
        return ruta === "/data/salas.json" ? new Response("error", { status: 500 }) : original.fetch(r as Request);
      },
    } as unknown as Env["ASSETS"];
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml"), env, ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).toContain("/rooms/futura<");
  });

  it("si el archivo no existe, se respeta el 404", async () => {
    env.ASSETS = { fetch: async () => new Response("no", { status: 404 }) } as unknown as Env["ASSETS"];
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml"), env, ctx);
    expect(r.status).toBe(404);
  });

  describe("con la caché del centro de datos", () => {
    const guardadas = new Map<string, Response>();
    let pendientes: Promise<unknown>[];
    const ctxCache = { waitUntil: (p: Promise<unknown>) => pendientes.push(p), passThroughOnException: () => {} } as unknown as ExecutionContext;
    const g = globalThis as { caches?: unknown };
    const pedir = async (init?: RequestInit) => {
      const r = await worker.fetch(new Request("https://agentfieldtrip.com/sitemap.xml", init), env, ctxCache);
      await Promise.all(pendientes);
      return r;
    };
    const lecturasDelSitemap = () => pedidas.filter((p) => p.endsWith("/sitemap.xml")).length;

    beforeEach(() => {
      guardadas.clear();
      pendientes = [];
      g.caches = {
        default: {
          match: async (r: Request) => guardadas.get(r.url)?.clone(),
          put: async (r: Request, resp: Response) => void guardadas.set(r.url, resp),
        },
      };
      (env as unknown as { CF_VERSION_METADATA: { id: string } }).CF_VERSION_METADATA = { id: "v1" };
    });
    afterEach(() => {
      delete g.caches;
    });

    it("la llave lleva la versión y el día; GET y HEAD siguientes salen de la caché", async () => {
      const hoy = new Date().toISOString().slice(0, 10);
      expect((await pedir()).status).toBe(200);
      expect([...guardadas.keys()]).toEqual([`https://agentfieldtrip.com/sitemap.xml?v=v1&d=${hoy}`]);
      expect((await pedir()).status).toBe(200);
      const head = await pedir({ method: "HEAD" });
      expect(head.status).toBe(200);
      expect(await head.text()).toBe("");
      expect(lecturasDelSitemap()).toBe(1);
    });

    it("lleva ETag y contesta 304 si el buscador ya lo tiene", async () => {
      const r = await pedir();
      const etag = r.headers.get("etag");
      expect(etag).toMatch(/^"v1-\d{4}-\d{2}-\d{2}"$/);
      const otra = await pedir({ headers: { "if-none-match": etag! } });
      expect(otra.status).toBe(304);
      expect(otra.headers.get("etag")).toBe(etag);
      expect(await otra.text()).toBe("");
    });

    it("si falla la lectura de las salas no se guarda ni lleva ETag", async () => {
      const original = env.ASSETS;
      env.ASSETS = {
        fetch: async (r: Request | string) =>
          new URL(typeof r === "string" ? r : r.url).pathname === "/data/salas.json" ? new Response("error", { status: 500 }) : original.fetch(r as Request),
      } as unknown as Env["ASSETS"];
      const r = await pedir();
      expect(r.status).toBe(200);
      expect(r.headers.get("etag")).toBeNull();
      expect(guardadas.size).toBe(0);
    });
  });

  it("/sitemap.xml pasa primero por el Worker (run_worker_first)", () => {
    expect(readFileSync("wrangler.jsonc", "utf8")).toContain('"/sitemap.xml"');
  });

  it("src/app/sitemap.ts lista todas las salas: el filtro por fecha es del Worker", () => {
    const fuente = readFileSync("src/app/sitemap.ts", "utf8");
    expect(fuente).not.toMatch(/enCuatroSemanas|s\.abre\s*<=/);
  });
});
