'use client';

import type { ElementType, ReactNode } from 'react';
import { lunesDe } from '@/lib/semanas';

/**
 * Semana vigente en el navegador: la que anotó el Worker en <meta name="rotacion" data-semana> (así coincide con el
 * HTML que quitó el Worker) o, si no pasó por el Worker, el lunes UTC de hoy dentro del plan. En el build (servidor)
 * es null: ahí se pintan todas las candidatas para que el Worker escoja. Ver src/lib/rotacion.ts.
 */
export function semanaVigente(): string | null {
  if (typeof document === 'undefined') return null;
  const meta = document.querySelector('meta[name="rotacion"]');
  const anotada = meta?.getAttribute('data-semana');
  if (anotada) return anotada;
  const [primera, ultima] = (meta?.getAttribute('content') ?? '').split(' ');
  if (!primera || !ultima) return null;
  const lunes = lunesDe(new Date().toISOString().slice(0, 10));
  return lunes < primera ? primera : lunes > ultima ? ultima : lunes;
}

/**
 * Algo que solo se ve ciertas semanas. En el build sale con todas sus semanas en `data-semanas` (y `hidden` si no es la
 * del build); el Worker quita las que no tocan y en el navegador se pinta lo mismo, sin choque al hidratar.
 * `prioridad`: semanas en que su imagen debe cargar primero (el Worker ajusta `loading`).
 */
export function Rota({
  semanas, primera, prioridad, as: Etiqueta = 'div', className, children, ...resto
}: {
  semanas: string[];
  /** Primera semana del plan (la del build). */
  primera: string;
  prioridad?: string[];
  as?: ElementType;
  className?: string;
  children: ReactNode;
  'aria-labelledby'?: string;
}) {
  const semana = semanaVigente();
  if (semana && !semanas.includes(semana)) return null;
  return (
    <Etiqueta
      {...resto}
      className={className}
      hidden={semana === null && !semanas.includes(primera) ? true : undefined}
      data-semanas={semanas.join(' ')}
      data-prioridad={prioridad ? prioridad.join(' ') : undefined}
    >
      {children}
    </Etiqueta>
  );
}

/**
 * Número que cambia con la rotación (salas abiertas, piezas a la vista). `porSemana`: el número de cada semana.
 * El Worker escribe el de esta semana en el texto y el navegador pinta el mismo.
 */
export function Cuenta({ porSemana, primera }: { porSemana: Record<string, number>; primera: string }) {
  const semana = semanaVigente() ?? primera;
  const n = porSemana[semana] ?? porSemana[primera] ?? 0;
  return <span data-cuentas={Object.entries(porSemana).map(([w, x]) => `${w}:${x}`).join(' ')}>{n}</span>;
}
