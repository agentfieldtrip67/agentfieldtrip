/**
 * srcset de un cartel de sala: la versión de 720 px para celular y la de 900 px para pantallas anchas.
 * contenido/exportar.py genera las dos; la de celular se llama <id>-720.webp.
 */
export function srcsetCartel(url: string): string {
  return `${url.replace(/\.webp$/, '-720.webp')} 720w, ${url} 900w`;
}
