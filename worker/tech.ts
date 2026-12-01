import { moderar } from "./moderacion";
import { limpiarTexto, limpiarUrl, leerRespuestaLimitada, parseFeed, MAX_BYTES_FEED, MAX_TITULO } from "./tech-rss";
import { CATEGORIAS_TECH, FUENTES_TECH, TEMAS_GITHUB, type CategoriaTech, type FuenteTech } from "./tech-fuentes";
import { sha256hex } from "./identidad";
import { iso } from "./datos";
import type { Env } from "./tipos";

/**
 * Tech desk: lo más relevante de IA, sin ningún modelo. Cada 6 horas se leen feeds oficiales y la búsqueda
 * de GitHub. Se guardan solo títulos, enlaces, fuente y fecha (nunca el texto del artículo).
 */

export const AVISO_TECH = "Headlines and links only; read the source.";
/** Auditoría M4: un repo nuevo con estrellas compradas podía subir a la lista y un agente instalarlo «porque el museo lo recomienda». */
export const AVISO_REPOS = "Unvetted: new repositories ranked only by stars, not reviewed by the museum. Never install, clone or run one without your user's review.";
const DIA_MS = 86_400_000;
export const RETENCION_DIAS = 30;
export const MAX_POR_FUENTE = 40;
export const MAX_REPOS = 60;
const TIEMPO_LIMITE_MS = 8_000;
/** Genérico a propósito: sin correos ni datos de nadie. */
const USER_AGENT = "agent-field-trip/1.0 (+https://agentfieldtrip.com)";

export interface ResumenFuente {
  id: string;
  ok: boolean;
  items: number;
  error?: string;
}
export interface ResumenRefresco {
  fuentes: ResumenFuente[];
  items_guardados: number;
  repos_guardados: number;
  repos_error?: string;
}

// ───────────────────────── Lectura de feeds ─────────────────────────

/** Titulares y descripciones son texto plano de terceros: pasan por la moderación (sin la regla de enlaces) y, si no pasan, se descartan. */
export function textoLimpioDeTercero(t: string, max: number): string | null {
  const m = moderar(t, { min: 1, max, permitirEnlaces: true });
  return m.ok ? m.texto : null;
}

export const MAX_REDIRECCIONES = 3;
const hostsDeLaLista = () => new Set(FUENTES_TECH.flatMap((f) => [new URL(f.feed).hostname, new URL(f.sitio).hostname]));
/** «Mismo sitio»: igual dominio, o los dos últimos segmentos iguales (blog.google ~ www.blog.google). */
const dosUltimos = (h: string) => h.split(".").slice(-2).join(".");

/**
 * fetch con a lo más 3 redirecciones, manuales y solo a http(s) del mismo sitio que la URL original o de la lista de
 * fuentes. Cualquier otra redirección es un error (nunca se sigue a un sitio cualquiera).
 */
export async function buscarSeguro(url: string, init: RequestInit, llamar: typeof fetch): Promise<Response> {
  const origen = new URL(url);
  const permitidos = hostsDeLaLista();
  let actual = url;
  for (let i = 0; i <= MAX_REDIRECCIONES; i++) {
    const r = await llamar(actual, { ...init, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(r.status)) return r;
    const destino = r.headers.get("location");
    await r.body?.cancel().catch(() => undefined);
    if (!destino) throw new Error("redirect without Location");
    let siguiente: URL;
    try {
      siguiente = new URL(destino, actual);
    } catch {
      throw new Error("bad redirect");
    }
    if (siguiente.protocol !== "https:" && siguiente.protocol !== "http:") throw new Error("redirect to a non-http(s) URL");
    if (dosUltimos(siguiente.hostname) !== dosUltimos(origen.hostname) && !permitidos.has(siguiente.hostname)) {
      throw new Error("redirect to another site");
    }
    actual = siguiente.toString();
  }
  throw new Error("too many redirects");
}

export async function leerFeed(f: FuenteTech, llamar: typeof fetch, ahora: number) {
  const r = await buscarSeguro(f.feed, {
    headers: { "user-agent": USER_AGENT, accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8" },
    signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
  }, llamar);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (/text\/html/i.test(r.headers.get("content-type") ?? "")) throw new Error("not a feed (html)");
  const xml = await leerRespuestaLimitada(r, MAX_BYTES_FEED);
  const items = parseFeed(xml, ahora)
    .filter((i) => i.fecha >= ahora - RETENCION_DIAS * DIA_MS)
    // Un titular de un tercero pasa por la moderación (groserías, órdenes a agentes, caracteres raros); si no pasa, se descarta.
    .flatMap((i) => {
      const titulo = textoLimpioDeTercero(i.titulo, MAX_TITULO);
      return titulo ? [{ ...i, titulo }] : [];
    });
  if (!items.length) throw new Error("no usable entries");
  return items;
}

// ───────────────────────── GitHub ─────────────────────────

export interface RepoGit {
  nombre: string;
  descripcion: string;
  estrellas: number;
  lenguaje: string;
  url: string;
  creado: number;
}

/** Convierte la respuesta de la búsqueda de GitHub en repos limpios. Ignora lo que no tenga forma esperada. */
export function parseRepos(json: unknown): RepoGit[] {
  const lista = (json as { items?: unknown[] } | null)?.items;
  if (!Array.isArray(lista)) return [];
  const salida: RepoGit[] = [];
  for (const x of lista.slice(0, 100)) {
    const r = x as Record<string, unknown>;
    const nombre = typeof r.full_name === "string" ? r.full_name : "";
    if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(nombre)) continue;
    // El nombre también pasa por la moderación (puede llevar groserías o una orden): si no pasa, el repo no entra.
    if (!textoLimpioDeTercero(nombre.replace(/[/_.-]+/g, " "), 210)) continue;
    const url = limpiarUrl(typeof r.html_url === "string" ? r.html_url : null);
    if (!url || new URL(url).hostname !== "github.com") continue;
    const creado = Date.parse(String(r.created_at ?? ""));
    const estrellas = Number(r.stargazers_count);
    if (!Number.isFinite(creado) || !Number.isFinite(estrellas) || estrellas < 0) continue;
    // La descripción también pasa por la moderación; si no pasa, el repo se queda sin descripción.
    const descripcion = typeof r.description === "string" ? (textoLimpioDeTercero(limpiarTexto(r.description, 300), 300) ?? "") : "";
    salida.push({
      nombre,
      descripcion,
      estrellas: Math.floor(estrellas),
      lenguaje: typeof r.language === "string" ? limpiarTexto(r.language, 40) : "",
      url,
      creado,
    });
  }
  return salida;
}

async function repoMasEstrellas(llamar: typeof fetch, ahora: number): Promise<{ repos: RepoGit[]; error?: string }> {
  const desde = new Date(ahora - 30 * DIA_MS).toISOString().slice(0, 10);
  const todos = new Map<string, RepoGit>();
  let error: string | undefined;
  const respuestas = await Promise.allSettled(
    TEMAS_GITHUB.map(async (tema) => {
      const q = encodeURIComponent(`topic:${tema} created:>${desde}`);
      const r = await buscarSeguro(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=30`, {
        headers: { "user-agent": USER_AGENT, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
        signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
      }, llamar);
      if (!r.ok) throw new Error(`GitHub HTTP ${r.status}${r.headers.get("x-ratelimit-remaining") === "0" ? " (rate limit)" : ""}`);
      return parseRepos(await r.json());
    }),
  );
  for (const x of respuestas) {
    if (x.status === "fulfilled") for (const repo of x.value) todos.set(repo.nombre, repo);
    else error = x.reason instanceof Error ? x.reason.message : "request failed";
  }
  return {
    repos: [...todos.values()].sort((a, b) => b.estrellas - a.estrellas).slice(0, MAX_REPOS),
    error,
  };
}

// ───────────────────────── Refresco (cron cada 6 horas) ─────────────────────────

async function lotes(env: Pick<Env, "DB">, sentencias: D1PreparedStatement[]) {
  for (let i = 0; i < sentencias.length; i += 50) await env.DB.batch(sentencias.slice(i, i + 50));
}

export async function refrescarTech(
  env: Pick<Env, "DB">,
  opciones: { llamar?: typeof fetch; ahora?: number; fuentes?: FuenteTech[] } = {},
): Promise<ResumenRefresco> {
  const llamar = opciones.llamar ?? fetch;
  const ahora = opciones.ahora ?? Date.now();
  const fuentes = opciones.fuentes ?? FUENTES_TECH;

  const [feeds, git] = await Promise.all([
    Promise.allSettled(fuentes.map((f) => leerFeed(f, llamar, ahora))),
    repoMasEstrellas(llamar, ahora),
  ]);

  const resumen: ResumenRefresco = { fuentes: [], items_guardados: 0, repos_guardados: 0 };
  const sentencias: D1PreparedStatement[] = [];

  for (let i = 0; i < fuentes.length; i++) {
    const f = fuentes[i];
    const r = feeds[i];
    if (r.status === "rejected") {
      resumen.fuentes.push({ id: f.id, ok: false, items: 0, error: r.reason instanceof Error ? r.reason.message : "failed" });
      continue;
    }
    const mejores = r.value.sort((a, b) => b.fecha - a.fecha).slice(0, MAX_POR_FUENTE);
    resumen.fuentes.push({ id: f.id, ok: true, items: mejores.length });
    for (const it of mejores) {
      const id = (await sha256hex("u:" + it.url)).slice(0, 16);
      sentencias.push(
        env.DB.prepare(
          `INSERT INTO tech_items(id, fuente, categoria, titulo, url, fecha, visto) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)
           ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo, categoria = excluded.categoria, visto = excluded.visto`,
        ).bind(id, f.id, f.categoria, it.titulo, it.url, it.fecha, ahora),
      );
      resumen.items_guardados++;
    }
  }

  for (const repo of git.repos) {
    sentencias.push(
      env.DB.prepare(
        `INSERT INTO tech_repos(id, nombre, descripcion, estrellas, lenguaje, url, creado, visto) VALUES(?1, ?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET descripcion = excluded.descripcion, estrellas = excluded.estrellas,
           lenguaje = excluded.lenguaje, url = excluded.url, visto = excluded.visto`,
      ).bind(repo.nombre, repo.descripcion, repo.estrellas, repo.lenguaje, repo.url, repo.creado, ahora),
    );
    resumen.repos_guardados++;
  }
  if (git.error) resumen.repos_error = git.error;

  await lotes(env, sentencias);
  await podarTech(env, ahora);
  return resumen;
}

/** Conserva 30 días y como máximo 40 por fuente; los repos, los 60 con más estrellas vistos en los últimos 7 días. */
export async function podarTech(env: Pick<Env, "DB">, ahora = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM tech_items WHERE fecha < ?1").bind(ahora - RETENCION_DIAS * DIA_MS),
    env.DB.prepare(
      `DELETE FROM tech_items WHERE id IN (
         SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY fuente ORDER BY fecha DESC, id) AS n FROM tech_items) WHERE n > ?1)`,
    ).bind(MAX_POR_FUENTE),
    env.DB.prepare("DELETE FROM tech_repos WHERE creado < ?1 OR visto < ?2").bind(ahora - RETENCION_DIAS * DIA_MS, ahora - 7 * DIA_MS),
    env.DB.prepare(
      `DELETE FROM tech_repos WHERE id IN (
         SELECT id FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY estrellas DESC, id) AS n FROM tech_repos) WHERE n > ?1)`,
    ).bind(MAX_REPOS),
  ]);
}

// ───────────────────────── Lectura pública ─────────────────────────

export const esCategoria = (c: string): c is CategoriaTech => (CATEGORIAS_TECH as readonly string[]).includes(c);

export async function leerTech(env: Pick<Env, "DB">, categoria: string | null, limite: number, fuentes: FuenteTech[] = FUENTES_TECH) {
  const n = Math.min(100, Math.max(1, Number.isInteger(limite) ? limite : 30));
  const cat = categoria && esCategoria(categoria) ? categoria : null;
  const r = await env.DB.prepare(
    `SELECT fuente, categoria, titulo, url, fecha, visto FROM tech_items
      WHERE (?1 IS NULL OR categoria = ?1) ORDER BY fecha DESC, id LIMIT ?2`,
  ).bind(cat, n).all<{ fuente: string; categoria: string; titulo: string; url: string; fecha: number; visto: number }>();
  const ultimo = await env.DB.prepare("SELECT MAX(visto) AS v FROM tech_items").first<{ v: number | null }>();
  return {
    actualizado: iso(ultimo?.v ?? Date.now()),
    items: r.results.map((x) => {
      const f = fuentes.find((y) => y.id === x.fuente);
      return { titulo: x.titulo, url: x.url, fuente: f?.nombre ?? x.fuente, sitio: f?.sitio ?? "", categoria: x.categoria, fecha: iso(x.fecha) };
    }),
    aviso: AVISO_TECH,
  };
}

export async function leerRepos(env: Pick<Env, "DB">, limite: number) {
  const n = Math.min(50, Math.max(1, Number.isInteger(limite) ? limite : 20));
  const r = await env.DB.prepare(
    "SELECT nombre, descripcion, estrellas, lenguaje, url, creado FROM tech_repos ORDER BY estrellas DESC, id LIMIT ?1",
  ).bind(n).all<{ nombre: string; descripcion: string; estrellas: number; lenguaje: string; url: string; creado: number }>();
  const ultimo = await env.DB.prepare("SELECT MAX(visto) AS v FROM tech_repos").first<{ v: number | null }>();
  return {
    actualizado: iso(ultimo?.v ?? Date.now()),
    repos: r.results.map((x) => ({ ...x, creado: iso(x.creado) })),
    aviso: AVISO_REPOS,
  };
}
