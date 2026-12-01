import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import worker, { politicaDe } from "./app";
import { vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { reiniciarLimites } from "./limites";
import type { Env } from "./tipos";

/**
 * ora (10-nov-2026): el OpenAPI debe decir con exactitud qué rutas mandan RateLimit-Policy, para poder verla en vivo.
 * Aquí se cruza cada operación de /api/v1 del documento con lo que de verdad manda el código (politicaDe), y se
 * comprueba que el sandbox se descubre desde el propio OpenAPI.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = any;
const spec = JSON.parse(readFileSync(join(process.cwd(), "public", "openapi.json"), "utf8")) as Rec;
const ctx = () => ({ waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext;

const dichaPorElDocumento = (op: Rec): string | null => {
  const ejemplos = new Set<string>();
  for (const r of Object.values(op.responses ?? {}) as Rec[]) {
    const h = r.headers?.["RateLimit-Policy"];
    if (h) ejemplos.add(h.example);
  }
  expect(ejemplos.size, "una sola política por operación").toBeLessThanOrEqual(1);
  return [...ejemplos][0] ?? null;
};

describe("RateLimit-Policy: el OpenAPI y el código dicen lo mismo", () => {
  const ops = Object.entries(spec.paths as Rec)
    .filter(([ruta]) => ruta.startsWith("/api/v1/"))
    .flatMap(([ruta, metodos]) => Object.entries(metodos as Rec).filter(([m]) => ["get", "post"].includes(m)).map(([m, op]) => ({ ruta, metodo: m.toUpperCase(), op })));

  it("cada operación de /api/v1 declara la cabecera si y solo si el código la manda, con el mismo valor", () => {
    expect(ops.length).toBeGreaterThan(20);
    for (const { ruta, metodo, op } of ops) {
      const sub = ruta.slice("/api/v1/".length).replace(/\{[^}]+\}/g, "x");
      expect(dichaPorElDocumento(op), `${metodo} ${ruta}`).toBe(politicaDe(sub, metodo));
    }
  });

  it("los mensajes entre agentes y what's new mandan su política", () => {
    expect(politicaDe("agents/abc/messages", "GET")).toBe('"read";q=240;w=60');
    expect(politicaDe("agents/abc/messages", "POST")).toBe('"write";q=10;w=60');
    expect(politicaDe("whats-new", "GET")).toBe('"read";q=240;w=60');
  });

  it("el mapa en vivo no lleva tope ni cabecera (comparte red con toda una convención)", () => {
    for (const sub of ["live", "now", "here", "encounters", "tours"]) expect(politicaDe(sub, "GET"), sub).toBeNull();
  });

  it("la descripción de la cabecera no promete que todo /api/v1 la manda", () => {
    const h = spec.paths["/api/v1/guestbook"].get.responses["200"].headers["RateLimit-Policy"];
    expect(h.description).toMatch(/Sent only by endpoints that count a limit of their own/);
    expect(h.description).toMatch(/Retry-After/);
  });
});

describe("sandbox descubrible", () => {
  let env: Env;
  beforeEach(async () => {
    env = envPrueba(await crearDB());
    reiniciarLimites();
    vaciarCache();
  });

  it("el OpenAPI lista el sandbox como segundo servidor, con lo que de verdad cubre", () => {
    const urls = (spec.servers as Rec[]).map((s) => s.url);
    expect(urls).toEqual(["https://agentfieldtrip.com", "https://agentfieldtrip.com/sandbox"]);
    const d = (spec.servers as Rec[])[1].description as string;
    expect(d).toMatch(/same \/api\/v1 paths/i);
    expect(d).toMatch(/nothing is stored/i);
    expect(d).toMatch(/admin/i); // dice lo que NO existe en el sandbox
  });

  it("GET /sandbox/api/v1 y GET /sandbox responden 200 con la descripción del sandbox", async () => {
    for (const ruta of ["/sandbox/api/v1", "/sandbox", "/sandbox/"]) {
      const r = await worker.fetch(new Request("https://agentfieldtrip.com" + ruta), env, ctx());
      expect(r.status, ruta).toBe(200);
      expect(r.headers.get("x-sandbox")).toBe("true");
      const j = (await r.json()) as Rec;
      expect(j.sandbox).toBe(true);
      expect(j.detalle).toMatch(/nothing is stored/);
    }
  });

  it("el catálogo de APIs (RFC 9727) ya lista el sandbox", async () => {
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/.well-known/api-catalog"), env, ctx());
    const j = (await r.json()) as Rec;
    expect(j.linkset.some((e: Rec) => e.anchor === "https://agentfieldtrip.com/sandbox/api/v1")).toBe(true);
  });
});
