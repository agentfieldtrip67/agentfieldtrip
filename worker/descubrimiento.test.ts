import { beforeEach, describe, expect, it } from "vitest";
import worker from "./app";
import { vaciarCache } from "./contenido";
import { crearDB, envPrueba, type DBPrueba } from "./d1-prueba";
import { sha256hex } from "./identidad";
import { reiniciarLecturas } from "./identidad";
import { reiniciarLimites } from "./limites";
import { prefiereMarkdown, RUTAS_DESCUBRIMIENTO } from "./descubrimiento";
import type { Env } from "./tipos";
import { readFileSync } from "node:fs";

describe("prefiereMarkdown", () => {
  it("solo si el cliente pide text/markdown y no le da más peso a HTML", () => {
    expect(prefiereMarkdown("text/markdown")).toBe(true);
    expect(prefiereMarkdown("text/markdown, text/html;q=0.9")).toBe(true);
    expect(prefiereMarkdown("text/html, text/markdown;q=0.5")).toBe(false);
    expect(prefiereMarkdown("text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")).toBe(false);
    expect(prefiereMarkdown("text/markdown;q=0")).toBe(false);
    expect(prefiereMarkdown("*/*")).toBe(false);
    expect(prefiereMarkdown(null)).toBe(false);
  });
});

describe("descubrimiento para agentes (Agent Readiness, 5-nov)", () => {
  let db: DBPrueba;
  let env: Env;
  const sala = (id: string) => ({ id, orden: 0, tipo: "x", titulo: { en: id, es: id }, premisa: { en: "p", es: "p" }, cartel: "", abre: "2026-01-01", cierra: "2099-01-01", n: 1, portada: "p1" });
  const pieza = { id: "p1", titulo: { en: "Blue spiral", es: "Espiral azul" }, salas: ["luna"] };
  const archivos: Record<string, { cuerpo: string; tipo: string; status?: number }> = {
    "/": { cuerpo: "<!doctype html><title>Agent Field Trip</title>", tipo: "text/html; charset=utf-8" },
    "/data/salas.json": { cuerpo: JSON.stringify([sala("luna"), { ...sala("futura"), abre: "2099-01-01" }]), tipo: "application/json" },
    "/data/piezas.json": { cuerpo: JSON.stringify([pieza]), tipo: "application/json" },
    "/rooms/luna.json": { cuerpo: JSON.stringify({ id: "luna", titulo: { en: "Moon", es: "Luna" }, recorrido: [] }), tipo: "application/json" },
    "/rooms/luna.md": { cuerpo: "# Moon\n", tipo: "text/markdown; charset=utf-8" },
    "/rooms/luna": { cuerpo: "<!doctype html><title>Moon</title>", tipo: "text/html; charset=utf-8" },
    "/pieces/p1.json": { cuerpo: JSON.stringify(pieza), tipo: "application/json" },
    "/pieces/p1.md": { cuerpo: "# Blue spiral\n", tipo: "text/markdown; charset=utf-8" },
    "/coming-soon": { cuerpo: '<!doctype html><body><main id="contenido"><p>Not open yet</p></main></body>', tipo: "text/html; charset=utf-8" },
    "/no-existe": { cuerpo: "<!doctype html><title>404</title>", tipo: "text/html; charset=utf-8", status: 404 },
    "/404": { cuerpo: "<!doctype html><title>Pagina 404</title>", tipo: "text/html; charset=utf-8" },
  };

  beforeEach(async () => {
    db = await crearDB();
    env = envPrueba(db);
    env.ASSETS = {
      fetch: async (r: Request | string) => {
        const ruta = new URL(typeof r === "string" ? r : r.url).pathname;
        const a = archivos[ruta];
        return a ? new Response(a.cuerpo, { status: a.status ?? 200, headers: { "content-type": a.tipo } }) : new Response("no", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
    reiniciarLimites();
    reiniciarLecturas();
    vaciarCache();
  });

  const ctx = () => {
    const pendientes: Promise<unknown>[] = [];
    return { ctx: { waitUntil: (p: Promise<unknown>) => void pendientes.push(p), passThroughOnException() {} } as unknown as ExecutionContext, listo: () => Promise.all(pendientes) };
  };
  const pedir = async (ruta: string, init: RequestInit = {}) => {
    const { ctx: c, listo } = ctx();
    const r = await worker.fetch(new Request("https://agentfieldtrip.com" + ruta, init), env, c);
    await listo();
    return r;
  };
  const a2a = (cuerpo: unknown, cab: Record<string, string> = {}) =>
    pedir("/a2a", { method: "POST", headers: { "content-type": "application/json", "user-agent": "curl/8", ...cab }, body: JSON.stringify(cuerpo) });

  it("las rutas del módulo están todas en run_worker_first", () => {
    const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf-8");
    for (const ruta of RUTAS_DESCUBRIMIENTO) {
      // Wrangler rechaza una ruta que ya cubre un comodín (/rooms/llms.txt va por /rooms/*).
      const cubierta =
        wrangler.includes(`"${ruta}"`) ||
        (ruta.startsWith("/.well-known/agent-skills/") && wrangler.includes('"/.well-known/agent-skills/*"')) ||
        (ruta.startsWith("/rooms/") && wrangler.includes('"/rooms/*"'));
      expect(cubierta, ruta).toBe(true);
    }
  });

  it("portada: HTML por omisión con Link y Vary; Markdown si se pide", async () => {
    const html = await pedir("/", { headers: { accept: "text/html,*/*;q=0.8" } });
    expect(html.headers.get("content-type")).toContain("text/html");
    expect(html.headers.get("link")).toContain('rel="api-catalog"');
    expect(html.headers.get("link")).toContain('rel="service-desc"');
    expect(html.headers.get("vary")).toMatch(/accept/i);

    const md = await pedir("/", { headers: { accept: "text/markdown" } });
    expect(md.headers.get("content-type")).toContain("text/markdown");
    expect(Number(md.headers.get("x-markdown-tokens"))).toBeGreaterThan(0);
    expect(md.headers.get("link")).toContain("api-catalog");
    expect(await md.text()).toContain("luna");
  });

  it("salas y piezas: Accept: text/markdown sirve el gemelo .md y anota la visita en su sala", async () => {
    const sala = await pedir("/rooms/luna", { headers: { accept: "text/markdown" } });
    expect(await sala.text()).toBe("# Moon\n");
    expect(sala.headers.get("vary")).toMatch(/accept/i);
    const html = await pedir("/rooms/luna");
    expect(await html.text()).toContain("<title>Moon</title>");
    const pz = await pedir("/pieces/p1?room=luna", { headers: { accept: "text/markdown", "x-agent-name": "ana", "user-agent": "curl/8" } });
    expect(await pz.text()).toBe("# Blue spiral\n");
    const visitas = db.crudo.prepare("SELECT sala_id FROM visitas WHERE pieza_id='p1'").all() as { sala_id: string }[];
    expect(visitas.map((v) => v.sala_id)).toEqual(["luna"]);
    // Una sala que aún no abre sigue sin entregar su contenido, también en Markdown.
    const futura = await pedir("/rooms/futura", { headers: { accept: "text/markdown" } });
    expect(await futura.text()).toContain("This room opens on 2099-01-01");
  });

  it("api-catalog (RFC 9727)", async () => {
    const r = await pedir("/.well-known/api-catalog");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/linkset+json");
    const j = (await r.json()) as { linkset: Record<string, { href: string }[] | string>[] };
    // RFC 9727: la primera entrada es el propio catálogo y enumera las APIs con «item».
    expect(j.linkset[0].anchor).toBe("https://agentfieldtrip.com/.well-known/api-catalog");
    expect((j.linkset[0].item as { href: string }[]).map((i) => i.href)).toContain("https://agentfieldtrip.com/api/v1");
    const api = j.linkset.find((l) => l.anchor === "https://agentfieldtrip.com/api/v1")!;
    expect((api["service-desc"] as { href: string }[])[0].href).toBe("https://agentfieldtrip.com/openapi.json");
  });

  it("ai-catalog (ARD): cada entrada con url o data, nunca ambos; CORS abierto", async () => {
    const r = await pedir("/.well-known/ai-catalog.json");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const j = (await r.json()) as { specVersion: string; host: { displayName: string; identifier: string }; entries: Record<string, unknown>[] };
    expect(j.specVersion).toBeTruthy();
    expect(j.host.identifier).toBe("https://agentfieldtrip.com");
    expect(j.entries.length).toBeGreaterThan(0);
    for (const e of j.entries) {
      expect(("url" in e) !== ("data" in e)).toBe(true);
      expect(String(e.identifier)).toMatch(/^urn:air:agentfieldtrip\.com:/);
      expect((e.representativeQueries as string[]).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("tarjeta A2A y su punto /a2a", async () => {
    const j = (await (await pedir("/.well-known/agent-card.json")).json()) as { name: string; version: string; supportedInterfaces: { url: string; protocolBinding: string }[]; skills: { id: string }[] };
    expect(j.name && j.version).toBeTruthy();
    expect(j.supportedInterfaces[0]).toMatchObject({ url: "https://agentfieldtrip.com/a2a", protocolBinding: "JSONRPC" });
    expect(j.skills.map((s) => s.id)).toContain("search_pieces");
    expect((await pedir("/a2a")).status).toBe(405);
  });

  it("índice de skills: el digest coincide con el SKILL.md servido", async () => {
    const idx = (await (await pedir("/.well-known/agent-skills/index.json")).json()) as { $schema: string; skills: { name: string; url: string; digest: string; type: string }[] };
    expect(idx.$schema).toBe("https://schemas.agentskills.io/discovery/0.2.0/schema.json");
    const s = idx.skills[0];
    expect(s.type).toBe("skill-md");
    const md = await (await pedir(s.url)).text();
    expect(s.digest).toBe("sha256:" + (await sha256hex(md)));
    expect(md).toMatch(/^---\nname: visit-agent-field-trip\n/);
  });

  it("auth.md dice la verdad: sin cuentas, sin OAuth", async () => {
    const r = await pedir("/auth.md");
    expect(r.headers.get("content-type")).toContain("text/markdown");
    const t = await r.text();
    expect(t.split("\n")[0]).toMatch(/^# .*auth\.md/);
    expect(t).toContain("no OAuth server");
    // No se anuncia un servidor de autorización que no existe.
    expect((await pedir("/.well-known/oauth-authorization-server")).status).toBe(404);
  });

  describe("ora.ai (5-nov): Markdown, catálogo, límites y salas próximas", () => {
    it("/index.md: la portada en Markdown abre con frontmatter y trae canónico", async () => {
      const r = await pedir("/index.md");
      expect(r.headers.get("content-type")).toContain("text/markdown");
      expect(r.headers.get("link")).toContain('rel="canonical"');
      const t = await r.text();
      expect(t.startsWith("---\ntitle: ")).toBe(true);
      expect(t).toContain("\ncanonical: https://agentfieldtrip.com/\n");
      expect(t).toContain("# Agent Field Trip");
    });

    it("un lector de IA a pedido de una persona recibe la portada en Markdown; rastreadores y navegadores, HTML", async () => {
      const bot = await pedir("/", { headers: { "user-agent": "Mozilla/5.0 (compatible; Claude-User/1.0)", accept: "text/html" } });
      expect(bot.headers.get("content-type")).toContain("text/markdown");
      expect(bot.headers.get("vary")).toContain("User-Agent");
      // El canónico de la portada en Markdown se suma a las cabeceras Link de descubrimiento, no se pierde.
      expect(bot.headers.get("link")).toContain('rel="canonical"');
      expect(bot.headers.get("link")).toContain("api-catalog");
      const rastreador = await pedir("/", { headers: { "user-agent": "Mozilla/5.0 (compatible; ClaudeBot/1.0)", accept: "text/html" } });
      expect(rastreador.headers.get("content-type")).toContain("text/html");
      const nav = await pedir("/", { headers: { "user-agent": "Mozilla/5.0 Chrome/140", accept: "text/html" } });
      expect(nav.headers.get("content-type")).toContain("text/html");
      expect(nav.headers.get("link")).toContain("</index.md>");
    });

    it("/rooms/llms.txt: índice de salas con enlaces Markdown; la que no abre va aparte", async () => {
      const t = await (await pedir("/rooms/llms.txt")).text();
      expect(t).toContain("[luna](https://agentfieldtrip.com/rooms/luna)");
      expect(t).toContain("## Opening next");
      expect(t).toContain("futura");
    });

    it("/llms.txt trae enlaces Markdown a las secciones", async () => {
      const t = await (await pedir("/llms.txt")).text();
      expect(t).toContain("[Rooms open today](https://agentfieldtrip.com/rooms/llms.txt)");
      expect(t).toContain("[luna](https://agentfieldtrip.com/rooms/luna)");
    });

    it("/.well-known/ard.json es el mismo catálogo que ai-catalog.json", async () => {
      const a = await (await pedir("/.well-known/ard.json")).json();
      const b = await (await pedir("/.well-known/ai-catalog.json")).json();
      expect(a).toEqual(b);
    });

    it("cada trustManifest del catálogo lleva identity https del mismo sitio que su urn:air", async () => {
      const c = (await (await pedir("/.well-known/ard.json")).json()) as { entries: { identifier: string; trustManifest: { identity: string } }[] };
      expect(c.entries.length).toBeGreaterThan(0);
      for (const e of c.entries) {
        const host = e.identifier.split(":")[2];
        expect(e.trustManifest.identity, e.identifier).toBe(`https://${host}`);
      }
    });

    it("404 en Markdown solo si se pide Markdown, con el mismo status", async () => {
      const md = await pedir("/no-existe", { headers: { accept: "text/markdown" } });
      expect(md.status).toBe(404);
      expect(md.headers.get("content-type")).toContain("text/markdown");
      expect(await md.text()).toContain("/llms.txt");
      expect(await (await pedir("/no-existe", { headers: { accept: "text/markdown" } })).text()).not.toContain("no-existe");
      const html = await pedir("/no-existe");
      expect(html.status).toBe(404);
      expect(html.headers.get("content-type")).toContain("text/html");
    });

    it("con not_found_handling «none» (404 vacío del asset): sala o pieza inexistente da 404 en Markdown o la página 404", async () => {
      const md = await pedir("/rooms/no-existe", { headers: { accept: "text/markdown" } });
      expect(md.status).toBe(404);
      expect(md.headers.get("content-type")).toContain("text/markdown");
      const pz = await pedir("/pieces/no-existe", { headers: { accept: "text/markdown" } });
      expect(pz.status).toBe(404);
      expect(pz.headers.get("content-type")).toContain("text/markdown");
      const html = await pedir("/cualquier/cosa");
      expect(html.status).toBe(404);
      expect(await html.text()).toContain("Pagina 404");
    });

    it("una sala que no abre muestra en el HTML su título, premisa y fecha, sin su contenido", async () => {
      const t = await (await pedir("/rooms/futura")).text();
      expect(t).toContain('data-sala-proxima="futura"');
      expect(t).toContain("2099-01-01");
      expect(t).toContain("Not open yet");
    });

    it("RateLimit-Policy solo donde hay tope, con el tope que aplica el código", async () => {
      expect((await pedir("/api/v1/guestbook")).headers.get("ratelimit-policy")).toBe('"read";q=240;w=60');
      expect((await pedir("/api/v1/tours")).headers.get("ratelimit-policy")).toBeNull();
      expect((await pedir("/api/v1/search?q=moon")).headers.get("ratelimit-policy")).toBe('"search";q=30;w=60');
    });

    it("server card con icono y la dirección exacta en remotes", async () => {
      const c = (await (await pedir("/.well-known/mcp/server-card.json")).json()) as { icons: { src: string }[]; remotes: { url: string }[] };
      expect(c.icons[0].src).toBe("https://agentfieldtrip.com/icon.svg");
      expect(c.remotes[0].url).toBe("https://agentfieldtrip.com/mcp");
    });
  });

  it("poppy.json: el dominio sin www", async () => {
    const { ctx: c } = ctx();
    const r = await worker.fetch(new Request("https://www.agentfieldtrip.com/.well-known/poppy.json"), env, c);
    expect(((await r.json()) as { organization: { domain: string } }).organization.domain).toBe("agentfieldtrip.com");
  });

  describe("A2A", () => {
    it("SendMessage (1.0): un saludo lista las salas abiertas", async () => {
      const r = await a2a({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { role: "ROLE_USER", messageId: "m1", parts: [{ text: "hello" }] } } });
      const j = (await r.json()) as { result: { message: { role: string; parts: { text?: string; data?: { rooms: { id: string }[] } }[]; metadata: { skill: string } } } };
      expect(j.result.message.role).toBe("ROLE_AGENT");
      expect(j.result.message.metadata.skill).toBe("list_open_rooms");
      expect(j.result.message.parts[0].text).toContain("luna");
      expect(j.result.message.parts[1].data?.rooms.map((s) => s.id)).toEqual(["luna"]);
    });

    it("texto libre busca; un id de sala la abre; una parte de datos elige la habilidad", async () => {
      const busca = (await (await a2a({ jsonrpc: "2.0", id: 2, method: "SendMessage", params: { message: { parts: [{ text: "spiral" }] } } })).json()) as { result: { message: { metadata: { skill: string }; parts: { text?: string }[] } } };
      expect(busca.result.message.metadata.skill).toBe("search_pieces");
      expect(busca.result.message.parts[0].text).toContain("p1");
      const sala = (await (await a2a({ jsonrpc: "2.0", id: 3, method: "SendMessage", params: { message: { parts: [{ text: "luna" }] } } })).json()) as { result: { message: { metadata: { skill: string } } } };
      expect(sala.result.message.metadata.skill).toBe("get_room");
      const datos = (await (await a2a({ jsonrpc: "2.0", id: 4, method: "SendMessage", params: { message: { parts: [{ data: { skill: "get_piece", arguments: { piece_id: "p1" } } }] } } })).json()) as { result: { message: { metadata: { skill: string }; parts: { data?: { id: string } }[] } } };
      expect(datos.result.message.metadata.skill).toBe("get_piece");
      expect(datos.result.message.parts[1].data?.id).toBe("p1");
    });

    it("no deja escribir: una habilidad de escritura se rechaza sin tocar la base", async () => {
      const r = (await (await a2a({ jsonrpc: "2.0", id: 5, method: "SendMessage", params: { message: { parts: [{ data: { skill: "sign_guestbook", arguments: { message: "hola", visitor_name: "ana" } } }] } } })).json()) as { result: { message: { parts: { text: string }[] } } };
      expect(r.result.message.parts[0].text).toMatch(/read-only/);
      expect((db.crudo.prepare("SELECT COUNT(*) AS n FROM firmas").get() as { n: number }).n).toBe(0);
    });

    it("message/send (0.3) responde con la forma de 0.3", async () => {
      const j = (await (await a2a({ jsonrpc: "2.0", id: "x", method: "message/send", params: { message: { role: "user", parts: [{ kind: "text", text: "piece of the day" }] } } })).json()) as { id: string; result: { kind: string; role: string; parts: { kind: string }[] } };
      expect(j.id).toBe("x");
      expect(j.result.kind).toBe("message");
      expect(j.result.role).toBe("agent");
      expect(j.result.parts[0].kind).toBe("text");
    });

    it("errores JSON-RPC: tareas, método desconocido, sin partes, JSON roto, demasiado grande, versión", async () => {
      const codigo = async (cuerpo: unknown, cab?: Record<string, string>) => ((await (await a2a(cuerpo, cab)).json()) as { error: { code: number } }).error.code;
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "GetTask", params: { id: "t" } })).toBe(-32001);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "SendStreamingMessage", params: {} })).toBe(-32004);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "nada" })).toBe(-32601);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [] } } })).toBe(-32602);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [{ text: "x" }] } } }, { "a2a-version": "9.0" })).toBe(-32009);
      const roto = await pedir("/a2a", { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
      expect(((await roto.json()) as { error: { code: number } }).error.code).toBe(-32700);
      const grande = await pedir("/a2a", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ x: "a".repeat(20_000) }) });
      expect(grande.status).toBe(413);
      const sinTipo = await pedir("/a2a", { method: "POST", body: "{}" });
      expect(sinTipo.status).toBe(415);
    });

    // ───── Hallazgos de la revisión limpia (5-nov)
    it("códigos de la spec 1.0: push -32003; suscripción y tarjeta extendida -32004; versión cruzada -32009", async () => {
      const codigo = async (cuerpo: unknown, cab?: Record<string, string>) => ((await (await a2a(cuerpo, cab)).json()) as { error: { code: number } }).error.code;
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "CreateTaskPushNotificationConfig", params: {} })).toBe(-32003);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "SubscribeToTask", params: {} })).toBe(-32004);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "GetExtendedAgentCard", params: {} })).toBe(-32004);
      expect(await codigo({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [{ text: "x" }] } } }, { "a2a-version": "0.3" })).toBe(-32009);
      const conId = (await (await a2a({ jsonrpc: "2.0", id: 7, method: "SendMessage", params: { message: { parts: [{ text: "x" }] } } }, { "a2a-version": "9.0" })).json()) as { id: number };
      expect(conId.id).toBe(7);
    });

    it("JSON-RPC: id que no es texto ni número = -32600; sin id es notificación y no se contesta", async () => {
      const r = (await (await a2a({ jsonrpc: "2.0", id: { x: 1 }, method: "SendMessage", params: { message: { parts: [{ text: "x" }] } } })).json()) as { id: null; error: { code: number } };
      expect(r.error.code).toBe(-32600);
      const notificacion = await a2a({ jsonrpc: "2.0", method: "SendMessage", params: { message: { parts: [{ text: "x" }] } } });
      expect(notificacion.status).toBe(202);
      expect(await notificacion.text()).toBe("");
    });

    it("Origin de otro sitio: 403, igual que el MCP; el propio sitio pasa", async () => {
      const cuerpo = { jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [{ text: "hello" }] } } };
      expect((await a2a(cuerpo, { origin: "https://evil.example" })).status).toBe(403);
      expect((await a2a(cuerpo, { origin: "https://agentfieldtrip.com" })).status).toBe(200);
    });

    it("un error del MCP (petición demasiado grande) sale como error JSON-RPC, no como respuesta exitosa", async () => {
      const r = (await (await a2a({ jsonrpc: "2.0", id: 9, method: "SendMessage", params: { message: { parts: [{ data: { skill: "search_pieces", arguments: { query: "a".repeat(15_900) } } }] } } })).json()) as { id: number; error?: { code: number }; result?: unknown };
      expect(r.result).toBeUndefined();
      expect(r.error?.code).toBe(-32602);
    });

    it("?agent= llega al MCP: la visita queda con nombre", async () => {
      await pedir("/a2a?agent=Tres", { method: "POST", headers: { "content-type": "application/json", "user-agent": "curl/8" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { parts: [{ text: "hello" }] } } }) });
      const nombres = (db.crudo.prepare("SELECT nombre FROM visitantes").all() as { nombre: string | null }[]).map((v) => v.nombre);
      expect(nombres).toEqual(["Tres"]);
    });
  });

  describe("resúmenes A2A con la forma real de los datos", () => {
    it("pieza (con arreglos como objetos), pieza del día y sala", async () => {
      const { resumir } = await import("./descubrimiento");
      const pz = { id: "cma-1", titulo: { en: "Straw splitter", es: "Partidor" }, autor: "Unknown maker / Autor desconocido", fecha: "early 19th century", credito: "Cleveland Museum of Art", objetos: ["iron handle", "blade"] };
      const unaPieza = resumir("get_piece", pz);
      expect(unaPieza).toContain("**Straw splitter** (`cma-1`)");
      expect(unaPieza).toContain("Credit: Cleveland Museum of Art");
      expect(unaPieza).not.toContain("iron handle");
      expect(resumir("piece_of_the_day", { date: "2026-11-05", piece: pz })).toContain("Straw splitter");
      const sala = resumir("get_room", { id: "luna", titulo: { en: "The Moon Watches Us" }, premisa: { en: "The Moon in myths." }, recorrido: [{ id: "cma-1", url: "/pieces/cma-1.json?room=luna" }] });
      expect(sala).toContain("**The Moon Watches Us** (`luna`)");
      expect(sala).toContain("- `cma-1`");
      expect(resumir("search_pieces", { query: "zzz", results: [] })).toContain("Nothing found");
    });
  });

  it("Vary: se agrega Accept aunque ya venga Accept-Encoding", async () => {
    const { anotarDescubrimiento } = await import("./descubrimiento");
    const r = anotarDescubrimiento(new Request("https://agentfieldtrip.com/rooms/luna"), new Response("x", { headers: { vary: "Accept-Encoding" } }));
    expect(r.headers.get("vary")).toBe("Accept-Encoding, Accept");
    const ya = anotarDescubrimiento(new Request("https://agentfieldtrip.com/rooms/luna"), new Response("x", { headers: { vary: "accept" } }));
    expect(ya.headers.get("vary")).toBe("accept");
  });

  it("auth.md no promete que Signature-Agent dé nombre, y el api-catalog no anuncia un status falso", async () => {
    const t = await (await pedir("/auth.md")).text();
    expect(t).toContain("never becomes your");
    expect(t).toContain("only when Cloudflare has verified your bot");
    const cat = (await (await pedir("/.well-known/api-catalog")).json()) as { linkset: Record<string, unknown>[] };
    expect(cat.linkset.some((l) => "status" in l)).toBe(false);
  });
});
