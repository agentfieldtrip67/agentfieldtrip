import { beforeEach, describe, expect, it } from "vitest";
import { Contenido, vaciarCache } from "./contenido";
import { crearDB, envPrueba } from "./d1-prueba";
import { reiniciarLecturas } from "./identidad";
import { reiniciarLimites } from "./limites";
import { manejarAsk } from "./nlweb";
import type { Env } from "./tipos";

const POLITICA = '"search";q=30;w=60';

const indice = [
  { id: "p1", titulo: { en: "Blue spiral", es: "Espiral azul" }, autor: "Ana Maker", fecha: "1890", fuente: "Museo X", imagen_url: "https://cdn.example/p1.jpg", etiquetas: ["spiral", "blue"], salas: ["luna"] },
  { id: "p2", titulo: { en: "Red spiral staircase", es: "Escalera roja" }, autor: "Unknown maker", fecha: "c. 1700", imagen_url: "https://cdn.example/p2.jpg", etiquetas: ["staircase"], salas: [] },
];
const detalles: Record<string, unknown> = {
  p1: {
    ...indice[0], licencia: "CC0-1.0", licencia_url: "https://creativecommons.org/publicdomain/zero/1.0/", credito: "Museo X, Gift of Y",
    ficha: { en: { se_ve: "A blue spiral on a gray background. Second sentence follows." } },
  },
};
const archivos: Record<string, unknown> = { "/data/piezas.json": indice };
for (const [id, d] of Object.entries(detalles)) archivos[`/pieces/${id}.json`] = d;

let env: Env;
let cont: Contenido;
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(async () => {
  archivos["/data/piezas.json"] = indice;
  env = envPrueba(await crearDB());
  env.ASSETS = {
    fetch: async (r: Request | string) => {
      const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
      return ruta in archivos ? new Response(JSON.stringify(archivos[ruta]), { headers: { "content-type": "application/json" } }) : new Response("no", { status: 404 });
    },
  } as unknown as Env["ASSETS"];
  cont = new Contenido(env);
  reiniciarLimites();
  reiniciarLecturas();
  vaciarCache();
});

const post = (cuerpo: unknown, cab: Record<string, string> = {}) =>
  manejarAsk(new Request("https://agentfieldtrip.com/ask", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.5", ...cab }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }), env, ctx, cont);
const get = (qs: string, cab: Record<string, string> = {}) =>
  manejarAsk(new Request("https://agentfieldtrip.com/ask" + qs, { headers: { "cf-connecting-ip": "203.0.113.5", ...cab } }), env, ctx, cont);
const eventos = (texto: string) =>
  texto.trim().split("\n\n").map((b) => {
    const [e, d] = b.split("\n");
    return { evento: e.replace("event: ", ""), datos: JSON.parse(d.replace("data: ", "")) };
  });

describe("NLWeb /ask", () => {
  it("responde con la forma conversational_search y datos reales de la pieza", async () => {
    const r = await post({ query: { text: "spiral" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
    expect(r.headers.get("ratelimit-policy")).toBe(POLITICA);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    const j = await r.json() as { _meta: Record<string, unknown>; results: Record<string, unknown>[] };
    expect(j._meta).toEqual({ response_type: "answer", response_format: "conversational_search", version: "0.55" });
    expect(j.results[0]["@type"]).toBe("SearchSummary");
    expect(j.results[0].text).toContain("2");
    const piezas = j.results.slice(1);
    expect(piezas).toHaveLength(2);
    const p1 = piezas.find((x) => x.identifier === "p1")!;
    expect(p1["@context"]).toBe("https://schema.org");
    expect(p1["@type"]).toBe("VisualArtwork");
    expect(p1.name).toBe("Blue spiral");
    expect(p1.url).toBe("https://agentfieldtrip.com/pieces/p1");
    expect(p1.image).toBe("https://cdn.example/p1.jpg");
    expect(p1.creator).toEqual({ "@type": "Person", name: "Ana Maker" });
    expect(p1.dateCreated).toBe("1890");
    expect(p1.license).toBe("https://creativecommons.org/publicdomain/zero/1.0/");
    expect(p1.creditText).toBe("Museo X, Gift of Y");
    expect(p1.description).toBe("A blue spiral on a gray background.");
    // Sin ficha ni licencia en el detalle no se inventan.
    const p2 = piezas.find((x) => x.identifier === "p2")!;
    expect(p2.license).toBeUndefined();
    expect(p2.creditText).toBeUndefined();
  });

  it("acepta GET con query y streaming=true", async () => {
    const r = await get("?query=spiral");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { results: unknown[] }).results.length).toBeGreaterThan(1);
    const s = await get("?query=staircase&streaming=true");
    expect(s.headers.get("content-type")).toMatch(/^text\/event-stream/);
  });

  it("hace streaming SSE en orden: start, result por item, complete", async () => {
    const r = await post({ query: { text: "spiral" }, prefer: { streaming: true } });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(r.headers.get("ratelimit-policy")).toBe(POLITICA);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    const ev = eventos(await r.text());
    expect(ev.map((e) => e.evento)).toEqual(["start", "result", "result", "result", "complete"]);
    expect(ev[0].datos._meta).toMatchObject({ response_type: "answer", version: "0.55", streaming: true });
    expect(ev.slice(1, 4).map((e) => e.datos.index)).toEqual([0, 1, 2]);
    expect(ev[1].datos.item["@type"]).toBe("SearchSummary");
    expect(ev[2].datos.item["@type"]).toBe("VisualArtwork");
    expect(ev[4].datos._meta).toMatchObject({ response_type: "answer", version: "0.55" });
  });

  it("también hace streaming con Accept: text/event-stream", async () => {
    const r = await post({ query: { text: "spiral" } }, { accept: "text/event-stream" });
    expect(r.headers.get("content-type")).toMatch(/^text\/event-stream/);
  });

  it("sin coincidencias: 200 con failure NO_RESULTS", async () => {
    const r = await post({ query: { text: "zzzzqqqq" } });
    expect(r.status).toBe(200);
    const j = await r.json() as { _meta: Record<string, unknown>; error: { code: string; message: string } };
    expect(j._meta.response_type).toBe("failure");
    expect(j.error.code).toBe("NO_RESULTS");
    expect(j.error.message).toBeTruthy();
  });

  it("NO_RESULTS en streaming llega como evento error", async () => {
    const r = await post({ query: { text: "zzzzqqqq" }, prefer: { streaming: true } });
    const ev = eventos(await r.text());
    expect(ev.map((e) => e.evento)).toEqual(["start", "error", "complete"]);
    expect(ev[1].datos.error.code).toBe("NO_RESULTS");
    expect(ev[2].datos._meta.response_type).toBe("failure");
  });

  it("petición mala: 400 INVALID_QUERY", async () => {
    const malas: unknown[] = [{}, { query: {} }, { query: { text: "   " } }, { query: { text: "x".repeat(201) } }, { query: { text: 5 } }, "{no es json", "[]"];
    for (const m of malas) {
      const r = await post(m);
      expect(r.status).toBe(400);
      expect(r.headers.get("ratelimit-policy")).toBe(POLITICA);
      const j = await r.json() as { _meta: Record<string, unknown>; error: { code: string } };
      expect(j._meta.response_type).toBe("failure");
      expect(j.error.code).toBe("INVALID_QUERY");
    }
  });

  it("cuerpo mayor de 8 KB: 400 INVALID_QUERY; y content-type que no es JSON también", async () => {
    const grande = await post({ query: { text: "spiral" }, meta: { relleno: "x".repeat(9000) } });
    expect(grande.status).toBe(400);
    expect(((await grande.json()) as { error: { code: string } }).error.code).toBe("INVALID_QUERY");
    const tipo = await post("query=spiral", { "content-type": "text/plain" });
    expect(tipo.status).toBe(400);
  });

  it("response_format distinto: UNSUPPORTED_FORMAT", async () => {
    const r = await post({ query: { text: "spiral" }, prefer: { response_format: "chatgpt_app" } });
    expect(r.status).toBe(200);
    const j = await r.json() as { _meta: Record<string, unknown>; error: { code: string } };
    expect(j._meta.response_type).toBe("failure");
    expect(j.error.code).toBe("UNSUPPORTED_FORMAT");
  });

  it("mode: summarize devuelve la lista y avisa que no hay resumen generado; generate es UNSUPPORTED_MODE", async () => {
    const s = await post({ query: { text: "spiral" }, prefer: { mode: "list, summarize" } });
    const j = await s.json() as { results: { text?: string }[] };
    expect(j.results.length).toBe(3);
    expect(j.results[0].text).toMatch(/no generated summary/i);
    const solo = await post({ query: { text: "spiral" }, prefer: { mode: "summarize" } });
    expect(((await solo.json()) as { results: unknown[] }).results.length).toBe(3);
    const g = await post({ query: { text: "spiral" }, prefer: { mode: "generate" } });
    expect(((await g.json()) as { error: { code: string } }).error.code).toBe("UNSUPPORTED_MODE");
  });

  it("limita a 10 resultados y a 30 peticiones por minuto con 429 RATE_LIMITED", async () => {
    for (let i = 0; i < 30; i++) expect((await post({ query: { text: "spiral" } })).status).toBe(200);
    const r = await post({ query: { text: "spiral" } });
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(r.headers.get("ratelimit-policy")).toBe(POLITICA);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    const j = await r.json() as { _meta: Record<string, unknown>; error: { code: string } };
    expect(j._meta.response_type).toBe("failure");
    expect(j.error.code).toBe("RATE_LIMITED");
  });

  it("nunca devuelve más de 10 piezas", async () => {
    const muchas = Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, titulo: { en: "Moon jar " + i, es: "Jarra" }, autor: "A" }));
    archivos["/data/piezas.json"] = muchas;
    vaciarCache();
    const j = await (await post({ query: { text: "moon" } })).json() as { results: { "@type": string; text?: string }[] };
    expect(j.results.filter((x) => x["@type"] === "VisualArtwork")).toHaveLength(10);
    expect(j.results[0].text).toContain("25");
  });
});
