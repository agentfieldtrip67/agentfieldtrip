/**
 * /sitemap.xml: Next lo exporta una vez con todas las salas (src/app/sitemap.ts) y el Worker quita, el día que se pide,
 * las que todavía no abren. Esas enseñan «próximamente» con noindex, y listarlas hacía que Search Console avisara
 * «Excluida por una etiqueta noindex» (9-nov). Así cada sala entra al sitemap el día que abre, sin volver a publicar.
 */
export function filtrarSitemap(xml: string, proximas: Set<string>): string {
  if (!proximas.size) return xml;
  return xml.replace(/<url>[\s\S]*?<\/url>\s*/g, (bloque) => {
    const m = bloque.match(/<loc>[^<]*\/rooms\/([A-Za-z0-9_-]+)<\/loc>/);
    return m && proximas.has(m[1]) ? "" : bloque;
  });
}
