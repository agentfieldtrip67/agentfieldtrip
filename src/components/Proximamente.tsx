'use client';

import Link from '@/components/Enlace';
import { useEffect, useState } from 'react';
import { Bi } from './Bi';

type S = { id: string; titulo: { en: string; es: string }; premisa: { en: string; es: string }; abre: string };

export function Proximamente() {
  const [s, setS] = useState<S | null | undefined>(undefined);

  useEffect(() => {
    const m = location.pathname.match(/^\/rooms\/([a-z0-9-]+)/) ?? location.search.match(/room=([a-z0-9-]+)/);
    const id = m?.[1];
    // Sin id no hay nada que buscar: se queda el título genérico (sin setState síncrono en el efecto).
    if (!id) return;
    fetch('/data/salas.json')
      .then((r) => r.json() as Promise<S[]>)
      .then((todas) => setS(todas.find((x) => x.id === id) ?? null))
      .catch(() => setS(null));
  }, []);

  const fecha = (iso: string, idioma: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(idioma, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div>
      {s ? (
        <>
          <h1 className="text-[48px] md:text-[80px]"><Bi en={s.titulo.en} es={s.titulo.es} /></h1>
          <Bi as="p" className="lectura mt-5 text-[22px] italic" en={s.premisa.en} es={s.premisa.es} />
          <p className="sello mt-8 size-44 p-4 text-[16px] text-[color:var(--rosa)]">
            <span className="text-[color:var(--tinta)]"><Bi en={`Opens ${fecha(s.abre, 'en-US')}`} es={`Abre el ${fecha(s.abre, 'es-MX')}`} /></span>
          </p>
        </>
      ) : (
        <h1 className="text-[48px] md:text-[80px]"><Bi en="Coming soon" es="Muy pronto" /></h1>
      )}
      <p className="t-ui mt-10">
        <Link href="/rooms" className="boton"><Bi en="See the rooms open now" es="Ver las salas abiertas" /></Link>
      </p>
    </div>
  );
}
