/**
 * Caché del borde (Cache API). La clave es origen + ruta, sin query (así ?v=1 y ?v=2 no llenan la caché), salvo que
 * se pase una `clave` propia (p. ej. una ruta con sus parámetros ya normalizados).
 */
export async function conCache(request: Request, ctx: ExecutionContext, producir: () => Promise<Response>, clave?: string): Promise<Response> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  if (!cache || request.method !== "GET") return producir();
  const u = new URL(request.url);
  const llave = new Request(u.origin + (clave ?? u.pathname));
  const guardada = await cache.match(llave);
  if (guardada) return guardada;
  const r = await producir();
  if (r.status === 200 && /max-age=\d+/.test(r.headers.get("cache-control") ?? "")) ctx.waitUntil(cache.put(llave, r.clone()).catch(() => undefined));
  return r;
}

/**
 * Fija cuánto vive una respuesta 200 (en la caché y en el navegador). Sin esto, el HTML de un archivo estático hereda
 * su max-age (4 h) y conCache lo guarda todo ese tiempo (8-nov). Las demás respuestas pasan igual.
 */
export function conMaxAge(r: Response, segundos: number): Response {
  if (r.status !== 200) return r;
  const h = new Headers(r.headers);
  h.set("cache-control", `public, max-age=${segundos}`);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

/** Rutas de caché propias del MCP (no son rutas públicas: la REST nunca las sirve). La purga de un visitante las borra. */
export const rutasCacheMcp = (id: string) => [`/__mcp/agents/${id}`, `/__mcp/agents/${id}/postcard`];

/**
 * Lo mismo para un valor JSON que no viene de un GET (p. ej. una herramienta del MCP), bajo una `ruta` PROPIA (ver
 * rutasCacheMcp): nunca la de una ruta REST, que tiene otra forma de respuesta. Solo se guarda si `guardar(v)`.
 */
export async function cacheJson<T>(origen: string, ruta: string, segundos: number, ctx: ExecutionContext, producir: () => Promise<T>, guardar: (v: T) => boolean = (v) => v != null): Promise<T> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  if (!cache) return producir();
  const llave = new Request(origen + ruta);
  const guardada = await cache.match(llave);
  if (guardada) return (await guardada.json()) as T;
  const v = await producir();
  if (!guardar(v)) return v;
  const r = new Response(JSON.stringify(v), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${segundos}` } });
  ctx.waitUntil(cache.put(llave, r).catch(() => undefined));
  return v;
}

/** Versión del deploy (la misma que parte la caché de lo que cambia de forma entre deploys). */
export const versionDeDeploy = (env: unknown): string => (env as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id ?? "";

/** Llave de caché del replay del mapa: la usan la ruta (guardar) y la purga de un visitante (borrar). Un solo lugar. */
export const llaveReplay = (prefijo: "/api/v1" | "/sandbox/api/v1", version: string) => `${prefijo}/replay?v=${version}`;
