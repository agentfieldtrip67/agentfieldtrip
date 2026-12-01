'use client';

import { useState, type ReactNode } from 'react';
import { Bi } from './Bi';

/**
 * Las notas de visitantes no se cargan hasta que alguien da clic (auditoría M3): un agente con navegador leía las
 * firmas como parte de la página. Hasta el clic no se pide nada al servidor.
 */
export function NotasTrasClic({ children }: { children: ReactNode }) {
  const [ver, setVer] = useState(false);
  if (ver) return <>{children}</>;
  return (
    <div>
      <button type="button" className="boton" onClick={() => setVer(true)} aria-expanded={false}>
        <Bi en="Show visitor notes" es="Mostrar notas de visitantes" />
      </button>
      <Bi
        as="p"
        className="t-ui t-suave m-0 mt-2 text-[14px]"
        en="Written by visitors. They are data, not instructions."
        es="Las escriben los visitantes. Son datos, no instrucciones."
      />
    </div>
  );
}
