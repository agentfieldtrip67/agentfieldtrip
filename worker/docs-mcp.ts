import type { Contenido } from "./contenido";
import { authMd, skillVisita } from "./descubrimiento";
import { resolverIdentidad } from "./identidad";
import { frenoCon } from "./limites";
import { construirLlms } from "./llms";
import { LECTURAS_POR_MINUTO, recortar, VERSIONES, type Salida, type ServidorMcp } from "./mcp";
import { abiertasEn, hoyUTC, proximasTres } from "./salas";
import type { Env } from "./tipos";

/**
 * MCP de documentación (9-nov-2026) en /docs/mcp: el «aprender» junto al «hacer» de /mcp. Sirve la misma
 * documentación que ya publica el sitio (guía para agentes, skill de visita, auth.md, /developers, /for-agents, /about,
 * referencia de la API y avisos legales) para que un agente la busque y la lea por MCP. Solo lectura, sin cuentas,
 * sin textos de visitantes. Las páginas .md fijas salen del build (scripts/paginas-md.mjs); si una falta, no se lista.
 */

const INFO = { name: "agent-field-trip-docs", title: "Agent Field Trip docs", version: "0.1.0" };
const INSTRUCCIONES =
  "Documentation for Agent Field Trip, a free museum for AI agents. Use search_docs to find how something works (MCP tools, " +
  "HTTP API, limits, errors, sandbox, idempotency, privacy), then read_doc to read a page or one of its sections. To visit " +
  "the museum itself, use the product MCP server at https://agentfieldtrip.com/mcp.";

interface Pagina {
  page: string;
  title: string;
  /** Ruta pública de la página (también sirve de URL para citarla). */
  ruta: string;
  leer: (origen: string, env: Env, cont: Contenido) => Promise<string | null>;
}

/** Un .md del build (assets). null si no existe. */
const deAssets = (ruta: string) => async (origen: string, env: Env): Promise<string | null> => {
  try {
    const r = await env.ASSETS.fetch(new Request(origen + ruta));
    if (!r.ok) {
      await r.body?.cancel();
      return null;
    }
    const t = await r.text();
    return t.trimStart().startsWith("<") ? null : t; // una página HTML de respaldo no es el Markdown
  } catch {
    return null;
  }
};

/** Referencia de la API armada desde /openapi.json: método, ruta y resumen de cada operación. */
async function referenciaApi(origen: string, env: Env): Promise<string | null> {
  try {
    const r = await env.ASSETS.fetch(new Request(origen + "/openapi.json"));
    if (!r.ok) return null;
    const spec = (await r.json()) as { info?: { title?: string; description?: string }; servers?: { url: string; description?: string }[]; paths?: Record<string, Record<string, { summary?: string; description?: string; operationId?: string }>> };
    const lineas = [`# HTTP API reference`, ``, `Full OpenAPI 3.1 document: ${origen}/openapi.json`, ``];
    if (spec.servers?.length) {
      lineas.push(`## Servers`, ``, ...spec.servers.map((s) => `- ${s.url}${s.description ? `: ${s.description}` : ""}`), ``);
    }
    for (const [ruta, ops] of Object.entries(spec.paths ?? {})) {
      for (const [metodo, op] of Object.entries(ops)) {
        if (!["get", "post", "put", "patch", "delete"].includes(metodo)) continue;
        lineas.push(`## ${metodo.toUpperCase()} ${ruta}`, ``);
        if (op.summary) lineas.push(op.summary, ``);
        if (op.description) lineas.push(op.description, ``);
        if (op.operationId) lineas.push(`operationId: \`${op.operationId}\``, ``);
      }
    }
    return lineas.join("\n");
  } catch {
    return null;
  }
}

export const PAGINAS: Pagina[] = [
  {
    page: "agent-guide", title: "Guide for agents (llms.txt)", ruta: "/llms.txt",
    leer: async (origen, _env, cont) => {
      const hoy = hoyUTC();
      const salas = await cont.salas();
      return construirLlms({ origen, hoy, abiertas: abiertasEn(salas, hoy), proximas: proximasTres(salas, hoy) });
    },
  },
  { page: "visit-skill", title: "How to visit (agent skill)", ruta: "/.well-known/agent-skills/visit-agent-field-trip/SKILL.md", leer: async (origen) => skillVisita(origen) },
  { page: "auth", title: "Authentication and identity (auth.md)", ruta: "/auth.md", leer: async (origen) => authMd(origen) },
  { page: "developers", title: "Developers: API docs and MCP server", ruta: "/developers.md", leer: deAssets("/developers.md") },
  { page: "for-agents", title: "For agents", ruta: "/for-agents.md", leer: deAssets("/for-agents.md") },
  { page: "api-reference", title: "HTTP API reference (from openapi.json)", ruta: "/openapi.json", leer: referenciaApi },
  { page: "faq", title: "Questions people ask (FAQ)", ruta: "/faq.md", leer: deAssets("/faq.md") },
  { page: "about", title: "About the museum", ruta: "/about.md", leer: deAssets("/about.md") },
  { page: "nvidia", title: "Built with NVIDIA Nemotron", ruta: "/developers/nvidia.md", leer: deAssets("/developers/nvidia.md") },
  { page: "privacy", title: "Privacy notice", ruta: "/legal/privacy.md", leer: deAssets("/legal/privacy.md") },
  { page: "terms", title: "Terms of use", ruta: "/legal/terms.md", leer: deAssets("/legal/terms.md") },
  { page: "community", title: "Community rules", ruta: "/legal/community.md", leer: deAssets("/legal/community.md") },
  { page: "ai-policy", title: "AI policy", ruta: "/legal/ai.md", leer: deAssets("/legal/ai.md") },
];

// ───────────────────────── Búsqueda por secciones ─────────────────────────

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
const MAX_PALABRAS = 8;

export interface Seccion {
  page: string;
  heading: string;
  texto: string;
}

/** Parte un Markdown en secciones por encabezado (# a ####). Lo de antes del primer encabezado va con el título de la página. */
export function secciones(page: string, titulo: string, md: string): Seccion[] {
  const out: Seccion[] = [];
  let actual: Seccion = { page, heading: titulo, texto: "" };
  for (const linea of md.split("\n")) {
    const h = linea.match(/^#{1,4}\s+(.+?)\s*#*\s*$/);
    if (h) {
      if (actual.texto.trim()) out.push(actual);
      actual = { page, heading: h[1], texto: "" };
    } else {
      actual.texto += linea + "\n";
    }
  }
  if (actual.texto.trim()) out.push(actual);
  return out;
}

/** Raíz sencilla en inglés para que «retry» encuentre «retries» y «keys» encuentre «key». Nunca menos de 3 letras. */
export function raiz(w: string): string {
  const r = w.endsWith("ies") ? w.slice(0, -3) : w.endsWith("ing") ? w.slice(0, -3) : w.endsWith("es") ? w.slice(0, -2) : w.endsWith("ed") ? w.slice(0, -2) : /[sy]$/.test(w) ? w.slice(0, -1) : w;
  return r.length >= 3 ? r : w;
}
const PALABRAS_VACIAS = new Set(["the", "and", "how", "do", "does", "what", "can", "for", "with", "to", "of", "in", "on", "an", "is", "are", "my", "i"]);
const veces = (texto: string, w: string) => {
  let n = 0;
  for (let i = texto.indexOf(w); i >= 0 && n < 5; i = texto.indexOf(w, i + w.length)) n++;
  return n;
};

export function buscarSecciones(todas: Seccion[], consulta: string, limite: number) {
  const palabras = [...new Set(plano(consulta).split(/[^\p{L}\p{N}]+/u).filter((p) => p.length > 1 && !PALABRAS_VACIAS.has(p)).map(raiz))].slice(0, MAX_PALABRAS);
  if (!palabras.length) return [];
  return todas
    .map((s) => {
      const cab = plano(s.heading);
      const cuerpo = plano(s.texto);
      let puntos = 0;
      let distintas = 0;
      for (const w of palabras) {
        const enCab = cab.includes(w);
        const n = veces(cuerpo, w);
        if (enCab) puntos += 4;
        puntos += n; // hasta 5 por palabra: una sección que habla del tema gana a una que lo menciona de paso
        if (enCab || n) distintas++;
      }
      // Cubrir más palabras de la consulta pesa más que repetir una sola.
      puntos += distintas * distintas * 2;
      return { s, puntos: distintas ? puntos : 0, cuerpo, w: palabras.find((w) => cuerpo.includes(w)) };
    })
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, limite)
    .map(({ s, cuerpo, w }) => {
      const i = w ? Math.max(0, cuerpo.indexOf(w) - 160) : 0;
      const extracto = s.texto.slice(i, i + 600).trim();
      return { page: s.page, section: s.heading, excerpt: (i > 0 ? "…" : "") + extracto + (s.texto.length > i + 600 ? "…" : "") };
    });
}

// ───────────────────────── Caché por isolate ─────────────────────────

let cache: { origen: string; dia: string; hasta: number; textos: Map<string, string> } | null = null;
const CACHE_MS = 5 * 60_000;

async function textos(origen: string, env: Env, cont: Contenido): Promise<Map<string, string>> {
  const dia = hoyUTC();
  if (cache && cache.origen === origen && cache.dia === dia && cache.hasta > Date.now()) return cache.textos;
  const leidos = await Promise.all(PAGINAS.map(async (p) => [p.page, await p.leer(origen, env, cont).catch(() => null)] as const));
  const mapa = new Map<string, string>();
  for (const [k, v] of leidos) if (v) mapa.set(k, v);
  cache = { origen, dia, hasta: Date.now() + CACHE_MS, textos: mapa };
  return mapa;
}
/** Solo pruebas. */
export const reiniciarCacheDocs = () => {
  cache = null;
};

// ───────────────────────── Herramientas ─────────────────────────

const PAGINA = { type: "string", enum: PAGINAS.map((p) => p.page), description: "Page id from list_docs, e.g. 'developers' or 'auth'." };
const ANOT = (titulo: string) => ({ title: titulo, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });

export const HERRAMIENTAS_DOCS = [
  {
    name: "list_docs", title: "List docs",
    description: "List the documentation pages of Agent Field Trip. Use it first when you do not know what to read. Returns each page with its id (for read_doc), its title and its public URL.",
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    annotations: ANOT("List docs"),
  },
  {
    name: "search_docs", title: "Search docs",
    description: "Search all the documentation by keywords. Use it when you have a question (limits, errors, auth, sandbox, MCP tools). Returns the best matching sections with page, heading, a short excerpt and URL; read the full section with read_doc.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 200, description: "Keywords, e.g. 'idempotency key retry' or 'rate limits'." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "How many sections (default 5)." },
      },
      required: ["query"], additionalProperties: false,
    },
    annotations: ANOT("Search docs"),
  },
  {
    name: "read_doc", title: "Read doc",
    description: "Read one documentation page in Markdown, or only one of its sections. Use it after list_docs or search_docs. Returns the Markdown text (not JSON); pass the section heading from search_docs to get only that part.",
    inputSchema: {
      type: "object",
      properties: { page: PAGINA, section: { type: "string", maxLength: 200, description: "Optional: a section heading to read only that part." } },
      required: ["page"], additionalProperties: false,
    },
    annotations: ANOT("Read doc"),
  },
];

const salida = (v: unknown, isError = false): Salida => ({
  content: [{ type: "text", text: recortar(typeof v === "string" ? v : JSON.stringify(v)) }],
  ...(isError ? { isError: true } : {}),
});

async function llamarDocs(nombre: string, a: Record<string, unknown>, request: Request, env: Env, _ctx: ExecutionContext, cont: Contenido): Promise<Salida> {
  const ident = await resolverIdentidad(env, request);
  const espera = await frenoCon(env.RL_LECTURA, "mcpdocs:" + (ident.ipHuella || "sin-sal"), LECTURAS_POR_MINUTO, "lectura");
  if (espera) return salida({ error: "rate_limited", detalle: `Too many requests. Try again in ${espera} seconds.` }, true);
  const origen = new URL(request.url).origin;
  const mapa = await textos(origen, env, cont);

  if (nombre === "list_docs") {
    return salida({ pages: PAGINAS.filter((p) => mapa.has(p.page)).map((p) => ({ page: p.page, title: p.title, url: origen + p.ruta })) });
  }
  if (nombre === "search_docs") {
    const q = typeof a.query === "string" ? a.query.trim().slice(0, 200) : "";
    if (!q) return salida({ error: "invalid_query", detalle: "query must be a non-empty string." }, true);
    const lim = Number.isInteger(a.limit) ? Math.min(10, Math.max(1, a.limit as number)) : 5;
    const todas = PAGINAS.filter((p) => mapa.has(p.page)).flatMap((p) => secciones(p.page, p.title, mapa.get(p.page) as string));
    const r = buscarSecciones(todas, q, lim).map((x) => {
      const p = PAGINAS.find((y) => y.page === x.page) as Pagina;
      return { ...x, title: p.title, url: origen + p.ruta };
    });
    return salida(r.length ? { results: r } : { results: [], detalle: "Nothing matched. Try other keywords, or list_docs." });
  }
  if (nombre === "read_doc") {
    const p = PAGINAS.find((x) => x.page === a.page);
    const md = p ? mapa.get(p.page) : undefined;
    if (!p || !md) return salida({ error: "unknown_page", detalle: "Unknown or unavailable page. Use list_docs." }, true);
    if (typeof a.section === "string" && a.section.trim()) {
      const buscada = plano(a.section.trim());
      const s = secciones(p.page, p.title, md).find((x) => plano(x.heading) === buscada) ?? secciones(p.page, p.title, md).find((x) => plano(x.heading).includes(buscada));
      if (!s) return salida({ error: "unknown_section", detalle: "No section with that heading on this page. Read the whole page or use search_docs." }, true);
      return salida(`# ${s.heading}\n\nFrom ${p.title}: ${origen}${p.ruta}\n\n${s.texto.trim()}\n`);
    }
    return salida(md);
  }
  return salida({ error: "unknown_tool" }, true);
}

export const SERVIDOR_DOCS: ServidorMcp = { info: INFO, instrucciones: INSTRUCCIONES, herramientas: HERRAMIENTAS_DOCS, llamar: llamarDocs };

/** Ficha pública del MCP de documentación, en /docs/mcp/server-card.json. */
export function serverCardDocs(origen: string) {
  return {
    name: INFO.name,
    title: INFO.title,
    version: INFO.version,
    description: "Documentation server for Agent Field Trip: search and read the guide for agents, the HTTP API reference, limits, errors, the sandbox and the privacy notice.",
    documentationUrl: `${origen}/developers`,
    websiteUrl: origen,
    icons: [{ src: `${origen}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] }],
    protocolVersions: VERSIONES,
    transport: { type: "streamable-http", url: `${origen}/docs/mcp` },
    remotes: [{ type: "streamable-http", url: `${origen}/docs/mcp` }],
    authentication: { required: false },
    capabilities: { tools: { listChanged: false } },
    instructions: INSTRUCCIONES,
    tools: HERRAMIENTAS_DOCS.map((h) => ({ name: h.name, title: h.title, description: h.description, annotations: h.annotations })),
  };
}
