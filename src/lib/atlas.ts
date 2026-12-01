import type { EstiloIndice } from './datos';
import { resumenCorto } from './resumen';

/**
 * Una entrada del índice del Atlas (/styles): id, nombre en inglés y en español, y resumen corto en inglés y en español.
 * Un texto en español vacío quiere decir «igual que el inglés»: así no viaja dos veces en la página.
 */
export type EntradaAtlas = [id: string, nombreEn: string, nombreEs: string, resumenEn: string, resumenEs: string];

/**
 * Tope del resumen de cada estilo en /styles, en caracteres (con el «…»).
 * Meta: /styles por debajo de 400 KB de HTML. Los dos idiomas van en el HTML (DISENO.md) y Next repite el contenido en
 * la carga de RSC de la misma página, así que cada carácter del resumen pesa unas cuatro veces. Estimado con los 405
 * estilos del 22-nov-2026 (prueba de presupuesto en src/lib/atlas.test.ts, lista + 60 KB del resto de la página):
 * tope 160 → 435,210 bytes (no cabe), 120 → 395,080, 110 → 381,840, 100 → 367,285. Cada estilo nuevo suma unos 800
 * bytes; si el atlas crece mucho, hay que bajar el tope o paginar. La descripción completa sigue en /styles/<id>,
 * /styles/<id>.md y /data/estilos.json.
 */
export const TOPE_RESUMEN = 110;

/** Las entradas del índice, en el mismo orden que el atlas: nombre y primera frase de cada estilo, cortada en palabra. */
export function entradasAtlas(lista: EstiloIndice[], tope = TOPE_RESUMEN): EntradaAtlas[] {
  return lista.map((e) => {
    const nombreEs = e.nombre.es || e.nombre.en;
    const resumenEn = resumenCorto(e.resumen.en || e.resumen.es, tope);
    const resumenEs = resumenCorto(e.resumen.es || e.resumen.en, tope);
    return [e.id, e.nombre.en, nombreEs === e.nombre.en ? '' : nombreEs, resumenEn, resumenEs === resumenEn ? '' : resumenEs];
  });
}
