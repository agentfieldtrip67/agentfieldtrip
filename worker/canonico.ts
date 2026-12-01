/**
 * Dominio canónico. www.agentfieldtrip.com llega al mismo Worker (custom_domain), pero sus páginas HTML mandan 301 al
 * dominio sin www: Search Console rastreaba las dos versiones (9-nov) y con la redirección Google junta todo en una sola.
 *
 * Solo páginas: la API, el MCP, el descubrimiento para agentes (/.well-known, /a2a) y todo lo que tiene extensión
 * (/llms.txt, /auth.md, /index.md, /feed.xml, /sitemap.xml, los gemelos .json y .md, postales, imágenes) contestan igual
 * en www. Así un cliente que no sigue redirecciones no se rompe, y lo que el descubrimiento anuncia con el origen de www
 * no rebota. Solo se redirige GET y HEAD; eso lo decide quien llama.
 */
export const HOST_CANONICO = "agentfieldtrip.com";
const HOST_WWW = "www.agentfieldtrip.com";
// 9-nov: también el sandbox, NLWeb /ask y el MCP de documentación (los anuncia el descubrimiento con el origen de la petición).
const SIN_REDIRECCION = [/^\/api\//, /^\/sandbox\/api(\/|$)/, /^\/ask$/, /^\/docs\/mcp(\/|$)/, /^\/mcp(\/|$)/, /^\/\.well-known\//, /^\/a2a$/, /\.[A-Za-z0-9]+$/];

export function urlCanonica(url: URL): URL | null {
  if (url.hostname !== HOST_WWW) return null;
  if (SIN_REDIRECCION.some((r) => r.test(url.pathname))) return null;
  // Se copia la URL y solo se cambia el host: con new URL(ruta, base), una ruta «//evil.com» mandaría fuera del sitio.
  const c = new URL(url.href);
  c.protocol = "https:";
  c.hostname = HOST_CANONICO;
  c.port = "";
  return c;
}
