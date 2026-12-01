// Antes de `next build`: arma public/blog/ con lo que el blog publica y que no es una página.
// - las imágenes de cada nota        → public/blog/<slug>/<archivo>
// - el gemelo Markdown de cada nota  → public/blog/<slug>.md
// - el índice para agentes           → public/blog/llms.txt
// - el feed Atom                     → public/blog/feed.xml
//
// public/blog/ se genera completa cada vez (está en .gitignore): la fuente es contenido/blog/. Las notas se leen con
// src/lib/blog.ts, que revisa cada una; si una viene mal, este script falla y el build no sigue.
//
// Solo se copian la portada y las imágenes que el cuerpo de la nota usa de verdad: lo demás que haya en la carpeta
// (nota.json, cuerpo.html, nota.md, cualquier otro archivo) no se publica.
//
// Node puro, sin dependencias (Node 24 lee el .ts directo, sin compilar).
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { feedAtom, gemeloMd, llmsBlog, notas, RAIZ_BLOG } from '../src/lib/blog.ts';

/** Escribe todo en `destino` leyendo las notas de `raiz`. Devuelve cuántas notas e imágenes salieron. */
export function generar(raiz = RAIZ_BLOG, destino = path.resolve('public', 'blog')) {
  const lista = notas(raiz);
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(destino, { recursive: true });
  let imagenes = 0;
  for (const n of lista) {
    const carpeta = path.join(destino, n.slug);
    mkdirSync(carpeta, { recursive: true });
    for (const archivo of n.imagenes) {
      copyFileSync(path.join(raiz, n.slug, archivo), path.join(carpeta, archivo));
      imagenes++;
    }
    writeFileSync(path.join(destino, `${n.slug}.md`), gemeloMd(n), 'utf8');
  }
  writeFileSync(path.join(destino, 'llms.txt'), llmsBlog(lista), 'utf8');
  writeFileSync(path.join(destino, 'feed.xml'), feedAtom(lista), 'utf8');
  return { notas: lista.length, imagenes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { notas: total, imagenes } = generar();
  if (total === 0) {
    // Con exportación estática, Next no construye /blog/[slug] sin al menos una nota («returned an empty array from
    // generateStaticParams»). Mejor decirlo aquí, claro, que dejar que el build truene minutos después.
    console.error(
      'blog-publico: no hay ninguna nota en contenido/blog/. El blog necesita al menos una para construirse.\n' +
        '  Entrega una desde el taller (notas-agentfieldtrip: herramientas\\nota.py pasar <slug>) o, si el blog se va a quitar,\n' +
        '  quita también src/app/blog y sus enlaces (Encabezado, Pie, sitemap).',
    );
    process.exit(1);
  }
  console.log(`blog-publico: ${total} notas, ${imagenes} imágenes, llms.txt y feed.xml en public/blog/`);
}
