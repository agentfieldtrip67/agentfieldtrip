// Después de `next build` y de limpiar-out.mjs: escribe el gemelo Markdown de cada página fija (out/about.html →
// out/about.md). Las salas y piezas ya traen su .md (contenido/exportar.py) y la portada la sirve el Worker (/index.md).
//
// Quedan fuera a propósito:
// - /rooms: su HTML trae a las ~300 salas candidatas de toda la temporada y el Worker quita las que no tocan esta
//   semana (worker/rotacion.ts). Un .md estático saldría con las salas que aún no abren. Para eso están /rooms/llms.txt
//   y el Accept: text/markdown de la portada, que sí respetan la rotación.
// - /guestbook: sin JavaScript solo trae la explicación de la taquilla (las firmas llegan por la API) y su <h1> no coincide
//   con la página; el contenido útil ya está en /api/v1/guestbook y en /for-agents.
// - /styles: 950 KB de HTML, el catálogo completo de estilos; cada estilo ya tiene su /styles/<id>.md y /styles/llms.txt.
//
// Node puro, sin dependencias. La conversión vive en src/lib/html-a-md.ts (Node 24 la lee directo, sin compilar).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DOCUMENTOS } from '../src/components/LegalDatos.ts';
import { htmlAMarkdown } from '../src/lib/html-a-md.ts';

/** Rutas públicas (sin .html ni .md) que tienen gemelo. Los documentos legales salen de LegalDatos.ts. */
export const RUTAS = [
  '/about',
  '/contact',
  '/developers',
  '/developers/nvidia',
  '/for-agents',
  '/faq',
  '/legal',
  ...DOCUMENTOS.map((d) => d.ruta),
];

/** Escribe los .md en `salida` leyendo los .html de ahí mismo. Devuelve lo hecho y lo que faltó. */
export function generar(salida) {
  const hechas = [];
  const faltaron = [];
  for (const ruta of RUTAS) {
    const archivo = path.join(salida, `${ruta}.html`);
    if (!existsSync(archivo)) {
      faltaron.push(`${ruta} (sin ${path.relative(process.cwd(), archivo)})`);
      continue;
    }
    const md = htmlAMarkdown(readFileSync(archivo, 'utf8'), { ruta });
    if (!md) {
      faltaron.push(`${ruta} (sin <main> o sin texto)`);
      continue;
    }
    const destino = path.join(salida, `${ruta}.md`);
    mkdirSync(path.dirname(destino), { recursive: true });
    writeFileSync(destino, md, 'utf8');
    hechas.push({ ruta, bytes: Buffer.byteLength(md) });
  }
  return { hechas, faltaron };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const salida = path.resolve(process.argv[2] ?? 'out');
  const { hechas, faltaron } = generar(salida);
  console.log(`paginas-md: ${hechas.length} gemelos .md escritos (${hechas.map((h) => h.ruta + '.md').join(', ')})`);
  if (faltaron.length) {
    console.error(`paginas-md: faltaron ${faltaron.length}: ${faltaron.join('; ')}`);
    process.exitCode = 1;
  }
}
