/**
 * Fechas reales de cambio de piezas y estilos, para el lastmod del sitemap.
 * Las escribe contenido/exportar.py en contenido/export/fechas.json (no va a public/): por id, {hash, fecha}.
 * Si el archivo no existe o está roto, devuelve vacío y el sitemap sale sin lastmod, sin romper el build.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export type Fechas = { piezas: Record<string, string>; estilos: Record<string, string> };

const RUTA = path.join(process.cwd(), 'contenido', 'export', 'fechas.json');
const AAAA_MM_DD = /^\d{4}-\d{2}-\d{2}$/;

function fechasDe(tipo: unknown): Record<string, string> {
  const salida: Record<string, string> = {};
  if (!tipo || typeof tipo !== 'object') return salida;
  for (const [id, v] of Object.entries(tipo as Record<string, unknown>)) {
    const fecha = (v as { fecha?: unknown } | null)?.fecha;
    if (typeof fecha === 'string' && AAAA_MM_DD.test(fecha)) salida[id] = fecha;
  }
  return salida;
}

export function leerFechas(ruta: string = RUTA): Fechas {
  try {
    const crudo = JSON.parse(readFileSync(ruta, 'utf8')) as { piezas?: unknown; estilos?: unknown };
    return { piezas: fechasDe(crudo.piezas), estilos: fechasDe(crudo.estilos) };
  } catch {
    return { piezas: {}, estilos: {} };
  }
}
