import { estado, hoyUTC, salas, type SalaIndice } from './datos';
import { lunesDe, masDias } from './semanas';

export { lunesDe };

/**
 * Rotación semanal en páginas estáticas (auditoría Codex H7). El HTML se exporta una vez, pero las salas cambian cada
 * lunes. Por eso las listas traen a TODAS las candidatas de las próximas semanas y cada una dice en `data-semanas`
 * en qué semanas (lunes UTC) se ve. Todo se calcula aquí, en el build; nadie más repite la lógica de la rotación:
 *
 * - El Worker (worker/rotacion.ts) QUITA del HTML lo que no toca esta semana y pone las cuentas en el texto. Así
 *   cualquier lector, también el que no hace caso de `hidden` ni corre JavaScript, ve solo la semana correcta.
 * - En el navegador, los componentes de src/components/Rota.tsx deciden con la misma semana (la que el Worker anota
 *   en <meta name="rotacion" data-semana>), así lo que React hidrata coincide con el HTML que llegó.
 *
 * Pasado el horizonte (16 semanas desde el build; antes 8: el 5-nov se subió para no depender de publicar cada 2 meses, y no a 26 porque las listas pesaban el doble) se queda la última semana calculada: hay que volver a construir y
 * desplegar antes de esa fecha (va en <meta name="rotacion" content="primera última">).
 */
export const HORIZONTE_SEMANAS = 16;


/** Filtro de edificio: Galería = todo menos ciencia; Observatorio = ciencia; '' = todas. */
export type FiltroEdificio = '' | 'galeria' | 'observatorio';
export const pasaFiltro = (s: Pick<SalaIndice, 'tipo'>, f: FiltroEdificio) =>
  f === '' ? true : f === 'observatorio' ? s.tipo === 'ciencia' : s.tipo !== 'ciencia';

const porOrden = (a: SalaIndice, b: SalaIndice) => a.orden - b.orden;
const porApertura = (a: SalaIndice, b: SalaIndice) => (a.abre === b.abre ? a.orden - b.orden : a.abre < b.abre ? -1 : 1);

/** Una sala candidata y las semanas en que se ve en su lista. `prioridad`: semanas en que va entre las 3 primeras. */
export interface Candidata { s: SalaIndice; semanas: string[]; prioridad: string[] }

export function planRotacion(filtro: FiltroEdificio = '', maxProximas = 9, hoy = hoyUTC()) {
  const todas = salas().filter((s) => pasaFiltro(s, filtro));
  const inicio = salas().reduce((m, s) => (s.abre < m ? s.abre : m), salas()[0]?.abre ?? hoy);
  // Antes de que arranque la temporada se ve su primera semana (igual que salasAbiertas()).
  const ref = hoy < inicio ? inicio : hoy;
  const semanas = Array.from({ length: HORIZONTE_SEMANAS + 1 }, (_, k) => masDias(lunesDe(ref), 7 * k));
  // La primera semana se evalúa con el día de hoy (o el arranque); las demás, en su lunes, cuando rotan.
  const diaDe = (w: string) => (w < ref ? ref : w);

  const listas = { abiertas: new Map<string, Candidata>(), destacadas: new Map<string, Candidata>(), resto: new Map<string, Candidata>(), proximas: new Map<string, Candidata>(), archivo: new Map<string, Candidata>() };
  const anotar = (m: Map<string, Candidata>, s: SalaIndice, w: string, prioridad: boolean) => {
    const c = m.get(s.id) ?? { s, semanas: [], prioridad: [] };
    c.semanas.push(w);
    if (prioridad) c.prioridad.push(w);
    m.set(s.id, c);
  };
  const cuentaSalas: Record<string, number> = {};
  const cuentaPiezas: Record<string, number> = {};
  const hay = { abiertas: [] as string[], proximas: [] as string[], archivo: [] as string[] };

  for (const w of semanas) {
    const dia = diaDe(w);
    const ab = todas.filter((s) => estado(s, dia) === 'abierta').sort(porOrden);
    const px = todas.filter((s) => estado(s, dia) === 'proxima').sort(porApertura).slice(0, maxProximas);
    const ar = todas.filter((s) => estado(s, dia) === 'archivo');
    ab.forEach((s, i) => anotar(listas.abiertas, s, w, i < 3));
    if (ab[0]) anotar(listas.destacadas, ab[0], w, true);
    ab.slice(1).forEach((s) => anotar(listas.resto, s, w, false));
    px.forEach((s) => anotar(listas.proximas, s, w, false));
    ar.forEach((s) => anotar(listas.archivo, s, w, false));
    cuentaSalas[w] = ab.length;
    cuentaPiezas[w] = ab.reduce((t, s) => t + s.n, 0);
    if (ab.length) hay.abiertas.push(w);
    if (px.length) hay.proximas.push(w);
    if (ar.length) hay.archivo.push(w);
  }

  const orden = (m: Map<string, Candidata>, f: (a: SalaIndice, b: SalaIndice) => number) => [...m.values()].sort((a, b) => f(a.s, b.s));
  return {
    semanas,
    primera: semanas[0],
    ultima: semanas[semanas.length - 1],
    /** Contenido de <meta name="rotacion">: primera y última semana del plan. */
    meta: `${semanas[0]} ${semanas[semanas.length - 1]}`,
    abiertas: orden(listas.abiertas, porOrden),
    destacadas: orden(listas.destacadas, porOrden),
    resto: orden(listas.resto, porOrden),
    proximas: orden(listas.proximas, porApertura),
    archivo: orden(listas.archivo, (a, b) => salas().indexOf(a) - salas().indexOf(b)),
    hay,
    cuentaSalas,
    cuentaPiezas,
    /** Salas abiertas en la semana del build (para lo que no rota, como el mapa sin JavaScript). */
    abiertasHoy: todas.filter((s) => estado(s, ref) === 'abierta').sort(porOrden),
  };
}
