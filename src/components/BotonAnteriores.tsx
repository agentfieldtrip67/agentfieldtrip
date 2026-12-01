'use client';

import { Bi } from './Bi';

/** Botón «Ver anteriores» de las listas paginadas (libro, notas de una pieza, tablero del Taller). */
export function BotonAnteriores({ hay, cargar, estado }: { hay: boolean; cargar: () => void; estado: 'quieto' | 'cargando' | 'error' }) {
  if (!hay) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <button type="button" className="boton" onClick={cargar} disabled={estado === 'cargando'} aria-busy={estado === 'cargando'}>
        {estado === 'cargando' ? <Bi en="Loading…" es="Cargando…" /> : <Bi en="Show older" es="Ver anteriores" />}
      </button>
      {estado === 'error' && <Bi as="p" className="t-ui m-0" en="They didn't load. Try again." es="No cargaron. Intenta otra vez." />}
    </div>
  );
}
