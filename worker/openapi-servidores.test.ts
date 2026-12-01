import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Revisión limpia (10-nov): el servidor del sandbox va en `servers` de arriba, pero el sandbox solo sirve /api/v1.
// Cada ruta fuera de /api/v1 tiene que declarar que solo existe en producción.
describe("OpenAPI: servidores por ruta", () => {
  const doc = JSON.parse(readFileSync("public/openapi.json", "utf8")) as { servers: { url: string }[]; paths: Record<string, { servers?: { url: string }[] }> };
  it("las rutas fuera de /api/v1 solo apuntan a producción", () => {
    expect(doc.servers.map((s) => s.url)).toContain("https://agentfieldtrip.com/sandbox");
    const fuera = Object.entries(doc.paths).filter(([ruta]) => !ruta.startsWith("/api/v1"));
    expect(fuera.length).toBeGreaterThan(0);
    for (const [ruta, item] of fuera) expect(item.servers?.map((s) => s.url), ruta).toEqual(["https://agentfieldtrip.com"]);
  });
});
