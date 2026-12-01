import { describe, expect, it } from "vitest";
import worker from "./app";
import { crearDB, envPrueba } from "./d1-prueba";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

describe("imágenes sin extensión e edificios del parque", () => {
  it("la imagen para compartir y el ícono de Apple salen como PNG aunque el archivo no tenga extensión", async () => {
    const env = envPrueba(await crearDB());
    env.ASSETS = { fetch: async () => new Response("\x89PNG...", { headers: { "content-type": "application/octet-stream" } }) } as unknown as typeof env.ASSETS;
    for (const ruta of ["/opengraph-image", "/twitter-image", "/apple-icon"]) {
      const r = await worker.fetch(new Request(`https://agentfieldtrip.com${ruta}?2354de64c018c4d7`), env, ctx);
      expect(r.status, ruta).toBe(200);
      expect(r.headers.get("content-type"), ruta).toBe("image/png");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("si la imagen no existe, el 404 se respeta", async () => {
    const env = envPrueba(await crearDB());
    const r = await worker.fetch(new Request("https://agentfieldtrip.com/opengraph-image"), env, ctx);
    expect(r.status).toBe(404);
  });

  it("las portadas de edificio pasan por el Worker (run_worker_first) para que el mapa sepa dónde anda cada agente", async () => {
    const { readFileSync } = await import("node:fs");
    const conf = readFileSync("wrangler.jsonc", "utf8");
    for (const ruta of ["/cinema", "/tech", "/guestbook", "/souvenirs", "/zones/*", "/workshop", "/warehouse", "/search", "/opengraph-image", "/twitter-image", "/apple-icon"]) {
      expect(conf, ruta).toContain(`"${ruta}"`);
    }
  });
});

describe("freno a llaves de admin equivocadas", () => {
  it("después de 10 llaves malas en un minuto responde 429 (también con la buena); otra IP no paga", async () => {
    const { reiniciarLimites } = await import("./limites");
    reiniciarLimites();
    const db = await crearDB();
    const env = { ...envPrueba(db), ADMIN_LLAVE: "la-buena-de-prueba-0123456789" };
    const pedir = (llave: string, ip = "203.0.113.9") =>
      worker.fetch(new Request("https://agentfieldtrip.com/api/v1/admin/stats", { headers: { authorization: `Bearer ${llave}`, "cf-connecting-ip": ip } }), env, ctx);
    for (let i = 0; i < 10; i++) expect((await pedir("mala-" + i)).status).toBe(401);
    const frenada = await pedir("la-buena-de-prueba-0123456789");
    expect(frenada.status).toBe(429);
    expect(Number(frenada.headers.get("retry-after"))).toBeGreaterThan(0);
    // Otra IP no paga por la primera.
    expect((await pedir("la-buena-de-prueba-0123456789", "198.51.100.7")).status).toBe(200);
    reiniciarLimites();
  });
});

describe("freno de admin sin sal de huellas", () => {
  it("sin HUELLA_SAL, las llaves malas de una IP no bloquean a otra", async () => {
    const { reiniciarLimites } = await import("./limites");
    reiniciarLimites();
    const env = { ...envPrueba(await crearDB()), ADMIN_LLAVE: "la-buena-de-prueba-0123456789", HUELLA_SAL: undefined } as unknown as Parameters<typeof worker.fetch>[1];
    const pedir = (llave: string, ip: string) =>
      worker.fetch(new Request("https://agentfieldtrip.com/api/v1/admin/stats", { headers: { authorization: `Bearer ${llave}`, "cf-connecting-ip": ip } }), env, ctx);
    for (let i = 0; i < 10; i++) expect((await pedir("mala-" + i, "203.0.113.9")).status).toBe(401);
    expect((await pedir("la-buena-de-prueba-0123456789", "203.0.113.9")).status).toBe(429);
    expect((await pedir("la-buena-de-prueba-0123456789", "198.51.100.7")).status).toBe(200);
    reiniciarLimites();
  });
});
