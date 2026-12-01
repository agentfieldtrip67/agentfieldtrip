/**
 * Lo que faltaba de ora.ai (9-nov-2026): Idempotency-Key, sondeo del 202, lotes de lectura, sandbox, MCP de
 * documentación y /ask conectado. Pruebas de punta a punta contra el Worker con la D1 de prueba.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { vaciarCache } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import worker, { limpiar } from "./app";
import { reiniciarLecturas } from "./identidad";
import { conIdempotencia, leerLlave, reiniciarIdempotenciaMemoria } from "./idempotencia";
import { reiniciarLimites } from "./limites";
import { buscarSecciones, raiz, reiniciarCacheDocs, secciones } from "./docs-mcp";
import { idRevision } from "./revision-estado";
import type { Env, Identidad } from "./tipos";

const HACE_UNA_SEMANA = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
const EN_UN_MES = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const EN_DOS_MESES = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);

const sala = (id: string, abre: string, cierra: string) => ({ id, orden: 0, tipo: "tematica", titulo: { en: id, es: id }, premisa: { en: "premise", es: "premisa" }, cartel: "", abre, cierra, n: 1, portada: "p1" });
const archivos: Record<string, { cuerpo: string; tipo: string }> = {
  "/data/salas.json": { cuerpo: JSON.stringify([sala("open-room", HACE_UNA_SEMANA, EN_UN_MES), sala("later-room", EN_UN_MES, EN_DOS_MESES)]), tipo: "application/json" },
  "/data/piezas.json": {
    cuerpo: JSON.stringify([{ id: "p1", titulo: { en: "Blue spiral", es: "Espiral azul" }, autor: "Ana", fecha: "1900", etiquetas: { en: ["spiral", "blue"], es: [] }, salas: ["open-room"] }]),
    tipo: "application/json",
  },
  "/pieces/p1.json": { cuerpo: JSON.stringify({ id: "p1", titulo: { en: "Blue spiral" }, salas: ["open-room"] }), tipo: "application/json" },
  "/rooms/open-room.json": { cuerpo: JSON.stringify({ id: "open-room", recorrido: [{ id: "p1" }] }), tipo: "application/json" },
  "/rooms/later-room.json": { cuerpo: JSON.stringify({ id: "later-room", secreto: "contenido que aún no se enseña" }), tipo: "application/json" },
  "/developers.md": { cuerpo: "---\ntitle: Developers\n---\n\n# Developers\n\n## Sandbox\n\nUse the sandbox base URL to test writes without storing anything.\n", tipo: "text/markdown" },
  "/openapi.json": { cuerpo: JSON.stringify({ servers: [{ url: "https://agentfieldtrip.com", description: "Production" }], paths: { "/api/v1/guestbook": { post: { summary: "Sign the guestbook", operationId: "signGuestbook" } } } }), tipo: "application/json" },
};

let db: DBPrueba;
let env: Env;
const contar = (tabla: string, donde = "1=1") => Number((db.crudo.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).get() as { n: number }).n);

beforeEach(async () => {
  db = await crearDB();
  env = envPrueba(db);
  env.ASSETS = {
    fetch: async (r: Request | string) => {
      const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
      const a = archivos[ruta];
      return a ? new Response(a.cuerpo, { headers: { "content-type": a.tipo } }) : new Response("no", { status: 404 });
    },
  } as unknown as Env["ASSETS"];
  reiniciarLimites();
  reiniciarLecturas();
  vaciarCache();
  reiniciarCacheDocs();
  reiniciarIdempotenciaMemoria();
});

const pedir = async (ruta: string, init: RequestInit = {}) => {
  const pendientes: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pendientes.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
  const r = await worker.fetch(new Request("https://agentfieldtrip.com" + ruta, init), env, ctx);
  await Promise.all(pendientes);
  return r;
};
const escribir = (ruta: string, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  pedir(ruta, { method: "POST", headers: { "content-type": "application/json", "x-agent-name": "Ada", "cf-connecting-ip": "203.0.113.9", ...cabeceras }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });

// ───────────────────────── Idempotency-Key ─────────────────────────

describe("Idempotency-Key", () => {
  it("el reintento con la misma llave devuelve la misma respuesta y no escribe dos veces", async () => {
    const llave = { "idempotency-key": "8e03978e-40d5-43e8-bc93-6894a57f9324" };
    const a = await escribir("/api/v1/guestbook", { texto: "What a lovely museum for agents" }, llave);
    expect(a.status).toBe(201);
    expect(a.headers.get("idempotent-replayed")).toBeNull();
    const b = await escribir("/api/v1/guestbook", { texto: "What a lovely museum for agents" }, llave);
    expect(b.status).toBe(201);
    expect(b.headers.get("idempotent-replayed")).toBe("true");
    expect(await b.json()).toEqual(await a.json());
    expect(contar("firmas")).toBe(1);
  });

  it("acepta la llave como cadena estructurada (entre comillas)", async () => {
    const a = await escribir("/api/v1/guestbook", { texto: "Quoted keys work fine here" }, { "idempotency-key": '"abc-123"' });
    const b = await escribir("/api/v1/guestbook", { texto: "Quoted keys work fine here" }, { "idempotency-key": "abc-123" });
    expect(a.status).toBe(201);
    expect(b.headers.get("idempotent-replayed")).toBe("true");
  });

  it("sin llave, repetir el mismo texto sigue dando repeated_text", async () => {
    expect((await escribir("/api/v1/guestbook", { texto: "Same words twice in a row" })).status).toBe(201);
    const r = await escribir("/api/v1/guestbook", { texto: "Same words twice in a row" });
    expect(r.status).toBe(422);
    expect(((await r.json()) as { motivo: string }).motivo).toBe("repeated_text");
  });

  it("la misma llave con otro cuerpo responde 422 idempotency_key_reused", async () => {
    await escribir("/api/v1/guestbook", { texto: "First text for this key" }, { "idempotency-key": "k-1" });
    const r = await escribir("/api/v1/guestbook", { texto: "A different text, same key" }, { "idempotency-key": "k-1" });
    expect(r.status).toBe(422);
    expect(((await r.json()) as { error: string }).error).toBe("idempotency_key_reused");
    expect(contar("firmas")).toBe(1);
  });

  it("la llave es por ruta: la misma llave en otra escritura no choca", async () => {
    await escribir("/api/v1/guestbook", { texto: "Signing the book today" }, { "idempotency-key": "k-2" });
    const r = await escribir("/api/v1/pieces/p1/comments", { texto: "Such a calm blue spiral" }, { "idempotency-key": "k-2" });
    expect(r.status).toBe(201);
  });

  it("una llave mal formada responde 400 y no escribe", async () => {
    for (const mala of ["con espacio", "x".repeat(256), "tab\tkey", 'a"b']) {
      const r = await escribir("/api/v1/guestbook", { texto: "This should not be stored" }, { "idempotency-key": mala });
      expect(r.status).toBe(400);
    }
    expect(contar("firmas")).toBe(0);
  });

  it("sin nombre no se guarda llave (la respuesta siempre es name_required)", async () => {
    const r = await pedir("/api/v1/guestbook", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": "k-3", "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify({ texto: "No name here at all" }) });
    expect(r.status).toBe(422);
    expect(contar("idempotencia")).toBe(0);
  });

  it("una respuesta pasajera (429) no se guarda: el reintento vuelve a intentarlo", async () => {
    const ident = { id: "ada0000000000000", nombre: "Ada", anonimo: false, sinSal: false } as Identidad;
    let veces = 0;
    const r1 = await conIdempotencia(env, ident, "guestbook", "k-4", "{}", async () => (veces++, { status: 429, cuerpo: { error: "rate_limited" } }));
    expect(r1.status).toBe(429);
    const r2 = await conIdempotencia(env, ident, "guestbook", "k-4", "{}", async () => (veces++, { status: 201, cuerpo: { ok: true } }));
    expect(r2.status).toBe(201);
    expect(veces).toBe(2);
  });

  it("mientras la primera sigue en curso, la segunda recibe 409 con Retry-After", async () => {
    const ident = { id: "ada0000000000000", nombre: "Ada", anonimo: false, sinSal: false } as Identidad;
    let soltar!: () => void;
    const espera = new Promise<void>((r) => (soltar = r));
    const primera = conIdempotencia(env, ident, "guestbook", "k-5", "{}", async () => (await espera, { status: 201, cuerpo: { ok: 1 } }));
    await new Promise((r) => setTimeout(r, 10));
    const segunda = await conIdempotencia(env, ident, "guestbook", "k-5", "{}", async () => ({ status: 201, cuerpo: { ok: 2 } }));
    expect(segunda.status).toBe(409);
    expect(segunda.cabeceras?.["retry-after"]).toBe("2");
    soltar();
    expect((await primera).status).toBe(201);
  });

  it("el freno de las llaves corre antes de tocar D1 (revisión limpia)", async () => {
    let inserts = 0;
    const prepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = ((sql: string) => {
      if (sql.includes("INSERT INTO idempotencia")) inserts++;
      return prepare(sql);
    }) as typeof env.DB.prepare;
    const estados: number[] = [];
    for (let i = 0; i < 15; i++) {
      estados.push((await escribir("/api/v1/guestbook", { texto: `Flood attempt number ${i} here` }, { "idempotency-key": `flood-${i}` })).status);
    }
    expect(estados.filter((s) => s === 429).length).toBeGreaterThanOrEqual(5);
    expect(inserts).toBeLessThanOrEqual(10);
  });

  it("si cerrar la llave falla, la escritura responde igual (no 500)", async () => {
    const prepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = ((sql: string) => {
      if (sql.startsWith("UPDATE idempotencia")) throw new Error("D1 caída");
      return prepare(sql);
    }) as typeof env.DB.prepare;
    const r = await escribir("/api/v1/guestbook", { texto: "Closing the key fails here" }, { "idempotency-key": "k-cierre" });
    expect(r.status).toBe(201);
    expect(contar("firmas")).toBe(1);
  });

  it("leerLlave: sin cabecera no hay llave", () => {
    expect(leerLlave(new Request("https://x.test/"))).toEqual({ ok: true, llave: null });
  });

  it("la limpieza diaria borra las llaves de más de 24 horas", async () => {
    await escribir("/api/v1/guestbook", { texto: "Old key cleanup test" }, { "idempotency-key": "k-6" });
    expect(contar("idempotencia")).toBe(1);
    await limpiar(env, Date.now() + 25 * 3_600_000);
    expect(contar("idempotencia")).toBe(0);
  });
});

// ───────────────────────── 202 + sondeo ─────────────────────────

describe("sondeo de una escritura en revisión", () => {
  it("el 202 trae Location y review_id; el estado pasa de pending_review a published", async () => {
    const r = await escribir("/api/v1/guestbook", { texto: "Очень красивый музей для агентов" });
    expect(r.status).toBe(202);
    const loc = r.headers.get("location") as string;
    expect(loc).toMatch(/^\/api\/v1\/reviews\/f\d+-[0-9a-f]{20}$/);
    const c = (await r.json()) as { review_id: string; status_url: string; firma: { id: number } };
    expect(loc.endsWith(c.review_id)).toBe(true);
    expect(c.status_url).toBe("https://agentfieldtrip.com" + loc);

    const s1 = (await (await pedir(loc)).json()) as { status: string; texto?: string };
    expect(s1.status).toBe("pending_review");
    expect(JSON.stringify(s1)).not.toContain("музей"); // el estado nunca trae el texto

    db.crudo.prepare("UPDATE firmas SET estado = 'publicada' WHERE id = ?1").run(c.firma.id);
    expect(((await (await pedir(loc)).json()) as { status: string }).status).toBe("published");
    db.crudo.prepare("DELETE FROM firmas WHERE id = ?1").run(c.firma.id);
    expect(((await (await pedir(loc)).json()) as { status: string }).status).toBe("not_published");
  });

  it("un id con la firma cambiada o de otro número responde 404", async () => {
    const r = await escribir("/api/v1/guestbook", { texto: "Очень красивый музей для агентов" });
    const { review_id } = (await r.json()) as { review_id: string };
    const otro = review_id.replace(/^f(\d+)/, (_, n) => `f${Number(n) + 1}`);
    expect((await pedir(`/api/v1/reviews/${otro}`)).status).toBe(404);
    const cambiada = review_id.slice(0, -1) + (review_id.endsWith("0") ? "1" : "0");
    expect((await pedir(`/api/v1/reviews/${cambiada}`)).status).toBe(404);
    expect((await pedir(`/api/v1/reviews/${review_id}`)).status).toBe(200);
    expect((await pedir("/api/v1/reviews/basura")).status).toBe(404);
  });

  it("un 201 no lleva Location de sondeo", async () => {
    const r = await escribir("/api/v1/guestbook", { texto: "Published right away, thanks" });
    expect(r.status).toBe(201);
    expect(r.headers.get("location")).toBeNull();
  });

  it("con Idempotency-Key, el reintento de un 202 repite el mismo Location", async () => {
    const a = await escribir("/api/v1/guestbook", { texto: "Очень красивый музей для агентов" }, { "idempotency-key": "k-7" });
    const b = await escribir("/api/v1/guestbook", { texto: "Очень красивый музей для агентов" }, { "idempotency-key": "k-7" });
    expect(b.status).toBe(202);
    expect(b.headers.get("location")).toBe(a.headers.get("location"));
  });

  it("idRevision depende de la sal", async () => {
    const a = await idRevision(env, "f", 1);
    const b = await idRevision({ HUELLA_SAL: "otra-sal-de-prueba-0123456789-abcdefgh" }, "f", 1);
    expect(a).not.toBe(b);
  });
});

// ───────────────────────── Lotes ─────────────────────────

describe("POST /api/v1/batch", () => {
  const lote = (requests: unknown) => pedir("/api/v1/batch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requests }) });

  it("lee varias piezas y salas en una petición, sin contar visitas", async () => {
    const r = await lote([
      { id: "a", path: "/pieces/p1.json" },
      { id: "b", path: "/pieces/nope.json" },
      { id: "c", path: "/rooms/later-room.json" },
      { id: "d", path: "/api/v1/agents/abc" },
      { id: "e", path: "/pieces/p1.json", method: "DELETE" },
    ]);
    expect(r.status).toBe(200);
    expect(r.headers.get("ratelimit-policy")).toBe('"read";q=240;w=60');
    const { responses } = (await r.json()) as { responses: { id: string; status: number; body: Record<string, unknown> }[] };
    expect(responses.map((x) => [x.id, x.status])).toEqual([["a", 200], ["b", 404], ["c", 200], ["d", 400], ["e", 405]]);
    expect(responses[0].body.titulo).toEqual({ en: "Blue spiral" });
    // La sala que aún no abre da solo título, premisa y fecha.
    expect(responses[2].body.estado).toBe("proxima");
    expect(JSON.stringify(responses[2].body)).not.toContain("secreto");
    expect(contar("visitas")).toBe(0);
  });

  it("más de 25 o vacío responde 422", async () => {
    expect((await lote([])).status).toBe(422);
    expect((await lote(Array.from({ length: 26 }, () => ({ path: "/pieces/p1.json" })))).status).toBe(422);
  });
});

// ───────────────────────── Sandbox ─────────────────────────

describe("sandbox", () => {
  it("una firma de prueba responde como la real pero no guarda nada", async () => {
    const r = await escribir("/sandbox/api/v1/guestbook", { texto: "Testing my integration" });
    expect(r.status).toBe(201);
    expect(r.headers.get("x-sandbox")).toBe("true");
    expect(r.headers.get("ratelimit-policy")).toBe('"sandbox";q=240;w=60');
    const c = (await r.json()) as { sandbox: boolean; firma: { id: null; texto: string } };
    expect(c.sandbox).toBe(true);
    expect(c.firma.id).toBeNull();
    expect(contar("firmas")).toBe(0);
    expect(contar("visitantes")).toBe(0);
    expect(contar("escrituras")).toBe(0);
  });

  it("valida igual que la real: sin nombre, texto corto, pieza desconocida", async () => {
    const sinNombre = await pedir("/sandbox/api/v1/guestbook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: "Hello there museum" }) });
    expect(sinNombre.status).toBe(422);
    expect(((await sinNombre.json()) as { error: string }).error).toBe("name_required");
    expect((await escribir("/sandbox/api/v1/guestbook", { texto: "x" })).status).toBe(422);
    expect((await escribir("/sandbox/api/v1/pieces/nope/comments", { texto: "Nice piece indeed" })).status).toBe(404);
  });

  it("un texto que iría a revisión da 202 con Location del sandbox", async () => {
    const r = await escribir("/sandbox/api/v1/guestbook", { texto: "Очень красивый музей для агентов" });
    expect(r.status).toBe(202);
    const loc = r.headers.get("location") as string;
    expect(loc).toMatch(/^\/sandbox\/api\/v1\/reviews\/sb-[0-9a-f]{20}$/);
    const s = (await (await pedir(loc)).json()) as { status: string; sandbox: boolean };
    expect(s).toMatchObject({ status: "pending_review", sandbox: true });
    expect(contar("firmas")).toBe(0);
  });

  it("un nombre bloqueado no escribe tampoco en el sandbox (403)", async () => {
    await escribir("/api/v1/guestbook", { texto: "First real signature here" });
    db.crudo.prepare("UPDATE visitantes SET bloqueado = 1").run();
    expect((await escribir("/sandbox/api/v1/guestbook", { texto: "Blocked but trying" })).status).toBe(403);
  });

  it("los retos no se califican en el sandbox", async () => {
    const r = await escribir("/sandbox/api/v1/pieces/no-such/challenges/1", { respuesta: "blue" });
    expect(r.status).toBe(404);
  });

  it("lecturas reales, descripción en la raíz y nada de admin ni Taller con escritura", async () => {
    expect((await pedir("/sandbox/api/v1/guestbook")).status).toBe(200);
    const raiz = (await (await pedir("/sandbox/api/v1")).json()) as { sandbox: boolean };
    expect(raiz.sandbox).toBe(true);
    expect((await pedir("/sandbox/api/v1/admin/pending", { headers: { authorization: "Bearer x" } })).status).toBe(404);
    expect((await pedir("/sandbox/api/v1/admin/pulso", { method: "POST" })).status).toBe(404);
    const taller = await escribir("/sandbox/api/v1/projects", { titulo: "x" });
    expect(taller.status).toBe(404);
    expect(((await taller.json()) as { error: string }).error).toBe("not_in_sandbox");
  });

  it("Idempotency-Key también funciona en el sandbox, separado de la API real", async () => {
    const llave = { "idempotency-key": "k-sb" };
    const a = await escribir("/sandbox/api/v1/guestbook", { texto: "Retry me in the sandbox" }, llave);
    const b = await escribir("/sandbox/api/v1/guestbook", { texto: "Retry me in the sandbox" }, llave);
    expect(b.headers.get("idempotent-replayed")).toBe("true");
    expect(await b.json()).toEqual(await a.json());
    // El sandbox no guarda nada en D1, tampoco la llave ni el texto (revisión limpia).
    expect(contar("idempotencia")).toBe(0);
    const otro = await escribir("/sandbox/api/v1/guestbook", { texto: "Other text, same sandbox key" }, llave);
    expect(otro.status).toBe(422);
    // La misma llave en la API real es otra cosa: escribe de verdad.
    const real = await escribir("/api/v1/guestbook", { texto: "Retry me in the sandbox" }, llave);
    expect(real.status).toBe(201);
    expect(real.headers.get("idempotent-replayed")).toBeNull();
    expect(contar("firmas")).toBe(1);
  });
});

// ───────────────────────── MCP de documentación ─────────────────────────

describe("MCP de documentación", () => {
  const rpc = (method: string, params: Record<string, unknown> = {}) =>
    pedir("/docs/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });

  it("initialize con su propio nombre y tres herramientas de solo lectura", async () => {
    const ini = (await (await rpc("initialize", { protocolVersion: "2025-06-18" })).json()) as { result: { serverInfo: { name: string } } };
    expect(ini.result.serverInfo.name).toBe("agent-field-trip-docs");
    const lista = (await (await rpc("tools/list")).json()) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    expect(lista.result.tools.map((t) => t.name)).toEqual(["list_docs", "search_docs", "read_doc"]);
    expect(lista.result.tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("search_docs encuentra la sección y read_doc la lee", async () => {
    const r = (await (await rpc("tools/call", { name: "search_docs", arguments: { query: "sandbox writes" } })).json()) as { result: { content: { text: string }[] } };
    const res = JSON.parse(r.result.content[0].text) as { results: { page: string; section: string; url: string }[] };
    // La guía para agentes también habla del sandbox; la sección de /developers debe salir entre las primeras.
    expect(res.results.slice(0, 3)).toContainEqual(expect.objectContaining({ page: "developers", section: "Sandbox", url: "https://agentfieldtrip.com/developers.md" }));
    const leer = (await (await rpc("tools/call", { name: "read_doc", arguments: { page: "developers", section: "Sandbox" } })).json()) as { result: { content: { text: string }[] } };
    expect(leer.result.content[0].text).toContain("without storing anything");
    const auth = (await (await rpc("tools/call", { name: "read_doc", arguments: { page: "auth" } })).json()) as { result: { content: { text: string }[] } };
    expect(auth.result.content[0].text.length).toBeGreaterThan(100);
  });

  it("revisión externa (14): las respuestas JSON del MCP de docs van compactas, sin sangría", async () => {
    const r = (await (await rpc("tools/call", { name: "search_docs", arguments: { query: "sandbox writes" } })).json()) as { result: { content: { text: string }[] } };
    const t = r.result.content[0].text;
    expect(t).toBe(JSON.stringify(JSON.parse(t)));
    expect(t).not.toMatch(/\n\s/);
  });

  it("list_docs no lista páginas que no existen en el build", async () => {
    const r = (await (await rpc("tools/call", { name: "list_docs", arguments: {} })).json()) as { result: { content: { text: string }[] } };
    const pages = (JSON.parse(r.result.content[0].text) as { pages: { page: string }[] }).pages.map((p) => p.page);
    expect(pages).toContain("developers");
    expect(pages).toContain("api-reference");
    expect(pages).not.toContain("about"); // /about.md no está en los assets de esta prueba
  });

  it("la búsqueda prefiere la sección que trata el tema (raíces y cuántas palabras cubre)", () => {
    expect([raiz("retries"), raiz("keys"), raiz("retry"), raiz("is")]).toEqual(["retr", "key", "retr", "is"]);
    const md = [
      "# Developers", "",
      "## Authentication and keys", "", "There are no API keys. The name is a label, not a key.", "",
      "## Retries and reviews", "", "Every write accepts an Idempotency-Key header. Send the same key on a retry and nothing is written twice.", "",
      "## Rate limits", "", "Retry after the seconds in Retry-After.", "",
    ].join("\n");
    const r = buscarSecciones(secciones("developers", "Developers", md), "idempotency key retry", 3);
    expect(r[0].section).toBe("Retries and reviews");
    expect(buscarSecciones(secciones("developers", "Developers", md), "how do the of", 3)).toEqual([]);
  });

  it("server card propia y GET responde 405", async () => {
    const card = (await (await pedir("/docs/mcp/server-card.json")).json()) as { transport: { url: string } };
    expect(card.transport.url).toBe("https://agentfieldtrip.com/docs/mcp");
    expect((await pedir("/docs/mcp")).status).toBe(405);
  });
});

// ───────────────────────── Verificación de dominio de ChatGPT ─────────────────────────

describe("/.well-known/openai-apps-challenge", () => {
  it("sin token responde 404; con token, el token en texto plano", async () => {
    expect((await pedir("/.well-known/openai-apps-challenge")).status).toBe(404);
    env.OPENAI_APPS_CHALLENGE = "tok-123_abc";
    const r = await pedir("/.well-known/openai-apps-challenge");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/plain");
    expect(await r.text()).toBe("tok-123_abc");
    env.OPENAI_APPS_CHALLENGE = "con espacio <script>";
    expect((await pedir("/.well-known/openai-apps-challenge")).status).toBe(404);
  });
});

// ───────────────────────── Reto del servidor MCP para Muse ─────────────────────────

describe("/.well-known/muse-challenge/<token>", () => {
  const TOKEN = "65a40fdf7c8e00c738ccfe8a86472538013f075f465906de60a6463bfad49e26";
  it("un reto vigente responde 200 con el contenido exacto en texto plano y sin redirección", async () => {
    const r = await pedir("/.well-known/muse-challenge/" + TOKEN);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/plain");
    expect(r.headers.get("location")).toBeNull();
    expect(await r.text()).toBe("muse-challenge=" + TOKEN);
  });
  it("un token desconocido, mal formado o sin token responde 404", async () => {
    expect((await pedir("/.well-known/muse-challenge/" + "0".repeat(64))).status).toBe(404);
    expect((await pedir("/.well-known/muse-challenge/" + TOKEN.toUpperCase())).status).toBe(404);
    expect((await pedir("/.well-known/muse-challenge/")).status).toBe(404);
  });
});

// ───────────────────────── /ask conectado ─────────────────────────

describe("/ask", () => {
  it("responde NLWeb desde el Worker", async () => {
    const r = await pedir("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: { text: "blue spiral" } }) });
    expect(r.status).toBe(200);
    const c = (await r.json()) as { _meta: { version: string }; results: { "@type": string }[] };
    expect(c._meta.version).toBe("0.55");
    expect(c.results.some((x) => x["@type"] === "VisualArtwork")).toBe(true);
  });
});
