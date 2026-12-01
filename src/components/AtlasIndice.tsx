'use client';

import type { EntradaAtlas } from '@/lib/atlas';
import Enlace from './Enlace';

/**
 * Índice del Atlas de estilos: por estilo, su nombre y una frase, enlazados a /styles/<id> (la ficha completa).
 *
 * Es componente de cliente a propósito, aunque no tiene estado. Next mete en el HTML la carga de RSC de la página: de un
 * componente de servidor repite cada elemento con todas sus clases, y de uno de cliente solo sus props (aquí, cinco
 * textos por estilo). Con la lista hecha en el servidor, /styles pesaba 2.27 MB. Por lo mismo las clases van una sola vez
 * en el <ul> (variantes `[&_x]:`) y no en cada <li>. Los dos idiomas van en el HTML; el CSS de `.bi` muestra uno.
 */
export function AtlasIndice({ estilos }: { estilos: EntradaAtlas[] }) {
  return (
    <ul className="m-0 mt-10 grid list-none gap-x-8 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-3 [&_a]:block [&_a]:h-full [&_a]:border-t-2 [&_a]:border-[color:var(--tinta)] [&_a]:pt-3 [&_a]:text-[color:var(--tinta)] [&_a]:no-underline [&_a:hover_h3]:underline [&_a:hover_h3]:decoration-[color:var(--rosa)] [&_a:hover_h3]:decoration-[3px] [&_a:hover_h3]:underline-offset-4 [&_h3]:text-[24px] [&_h3]:leading-tight [&_p]:mt-2 [&_p]:text-[16px]">
      {estilos.map(([id, nombreEn, nombreEs, resumenEn, resumenEs]) => (
        <li key={id}>
          <Enlace href={`/styles/${id}`}>
            <h3 lang="en" className="bi">{nombreEn}</h3>
            <h3 lang="es" className="bi">{nombreEs || nombreEn}</h3>
            {resumenEs ? (
              <>
                <p lang="en" className="bi">{resumenEn}</p>
                <p lang="es" className="bi">{resumenEs}</p>
              </>
            ) : resumenEn ? (
              <p>{resumenEn}</p>
            ) : null}
          </Enlace>
        </li>
      ))}
    </ul>
  );
}
