import { describe, expect, it } from "vitest";
import { conCache, conMaxAge } from "./cache";

// 8-nov: la portada salió sin estilos porque una versión nueva sirvió el HTML que guardó la anterior, y la copia
// vivía 4 h por heredar el max-age del archivo. La llave lleva la versión del deploy y la copia vive 5 min.
describe("caché del HTML de las páginas rotativas", () => {
  it("conMaxAge fija 5 min en un 200 y no toca los errores", async () => {
    const r = conMaxAge(new Response("<p>hola</p>", { headers: { "cache-control": "public, max-age=14400", "content-type": "text/html" } }), 300);
    expect(r.headers.get("cache-control")).toBe("public, max-age=300");
    expect(r.headers.get("content-type")).toBe("text/html");
    expect(await r.text()).toBe("<p>hola</p>");
    const e = conMaxAge(new Response("no", { status: 404, headers: { "cache-control": "public, max-age=14400" } }), 300);
    expect(e.headers.get("cache-control")).toBe("public, max-age=14400");
  });

  it("una versión nueva no ve lo que guardó la anterior", async () => {
    const guardadas = new Map<string, Response>();
    const g = globalThis as { caches?: unknown };
    const antes = g.caches;
    g.caches = { default: { match: async (r: Request) => guardadas.get(r.url)?.clone(), put: async (r: Request, resp: Response) => void guardadas.set(r.url, resp) } };
    try {
      const ctx = { waitUntil: (p: Promise<unknown>) => p, passThroughOnException() {} } as unknown as ExecutionContext;
      const pagina = (css: string) => async () => conMaxAge(new Response(css, { headers: { "cache-control": "public, max-age=14400" } }), 300);
      const vieja = await conCache(new Request("https://x.test/"), ctx, pagina("viejo.css"), "/?v=version-1");
      await new Promise((r) => setTimeout(r, 0));
      const nueva = await conCache(new Request("https://x.test/"), ctx, pagina("nuevo.css"), "/?v=version-2");
      expect(await vieja.text()).toBe("viejo.css");
      expect(await nueva.text()).toBe("nuevo.css");
      expect(guardadas.get("https://x.test/?v=version-2")?.headers.get("cache-control")).toBe("public, max-age=300");
    } finally {
      g.caches = antes;
    }
  });
});
