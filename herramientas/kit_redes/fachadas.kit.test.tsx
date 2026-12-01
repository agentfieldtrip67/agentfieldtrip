import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Fachada } from '@/components/Fachada';
import { ZONAS } from '@/lib/parque';

// No es una prueba del producto: escribe fachadas.json con el <g> de cada edificio, para el generador del kit.
test('exporta las fachadas de cartón', () => {
  const salida: Record<string, { color: string; nombre: { en: string; es: string }; svg: string }> = {};
  for (const z of ZONAS) {
    salida[z.id] = { color: z.tinta, nombre: z.nombre, svg: renderToStaticMarkup(<Fachada id={z.id} color={z.tinta} sinTexto />) };
  }
  writeFileSync(path.join(__dirname, 'fachadas.json'), JSON.stringify(salida, null, 1));
  expect(Object.keys(salida).length).toBe(ZONAS.length);
});
