'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { Pelicula } from '@/lib/datos';
import { licenciaHttps } from '@/lib/licencias';
import { cortarEnPalabra } from '@/lib/resumen';
import { Bi } from './Bi';

const decada = (p: Pelicula) => (p.anio ? Math.floor(p.anio / 10) * 10 : 0);

/**
 * Texto alternativo de la miniatura: qué es y de qué película. La imagen no va dentro de un enlace, así que nombrar la
 * película no repite el texto de ningún enlace. Hay títulos de Internet Archive que traen la descripción pegada (uno de
 * 298 caracteres): se corta en palabra completa.
 */
const altMiniatura = (p: Pick<Pelicula, 'titulo'>) => `Thumbnail of the film “${cortarEnPalabra(p.titulo, 100)}”`;

function Filtro({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`chip cursor-pointer ${activo ? 'bg-[color:var(--tinta)] text-[color:var(--papel)]' : ''}`}
    >
      {children}
    </button>
  );
}

/** Boletos de cine con filtro por década y por tema. */
export function CineLista({ pelis }: { pelis: Pelicula[] }) {
  const [dec, setDec] = useState<number | null>(null);
  const [tema, setTema] = useState<string | null>(null);
  const [caidas, setCaidas] = useState<Record<string, boolean>>({});

  const decadas = useMemo(() => [...new Set(pelis.map(decada).filter(Boolean))].sort(), [pelis]);
  const temas = useMemo(() => {
    const n = new Map<string, number>();
    pelis.forEach((p) => p.temas.forEach((t) => n.set(t, (n.get(t) ?? 0) + 1)));
    return [...n.entries()].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t]) => t);
  }, [pelis]);
  const lista = pelis.filter((p) => (dec === null || decada(p) === dec) && (tema === null || p.temas.includes(tema)));

  return (
    <>
      <div className="mt-8 grid gap-3" role="group" aria-label="Filters">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="t-etiqueta mr-2"><Bi en="Decade" es="Década" /></span>
          <Filtro activo={dec === null} onClick={() => setDec(null)}><Bi en="All" es="Todas" /></Filtro>
          {decadas.map((d) => (
            <Filtro key={d} activo={dec === d} onClick={() => setDec(d)}>{d}s</Filtro>
          ))}
        </div>
        {temas.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="t-etiqueta mr-2"><Bi en="Source" es="Fuente" /></span>
            <Filtro activo={tema === null} onClick={() => setTema(null)}><Bi en="All" es="Todos" /></Filtro>
            {temas.map((t) => (
              <Filtro key={t} activo={tema === t} onClick={() => setTema(t)}>{t}</Filtro>
            ))}
          </div>
        )}
        <p className="t-ui t-suave m-0 text-[14px]" aria-live="polite">
          <Bi en={`${lista.length} of ${pelis.length} films`} es={`${lista.length} de ${pelis.length} películas`} />
        </p>
      </div>

      {lista.length === 0 ? (
        <Bi as="p" className="t-ui mt-10" en="No films match these filters." es="Ninguna película coincide con estos filtros." />
      ) : (
        <ul className="m-0 mt-8 p-0 list-none grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {lista.map((p) => (
            <li key={p.id}>
              <article className="boleto flex h-full flex-col">
                <div className="aspect-[4/3] overflow-hidden bg-[color:var(--papel)]">
                  {caidas[p.id] ? (
                    <div className="grid h-full place-items-center p-4 text-center t-ui t-suave text-[14px]">
                      <Bi en="Thumbnail unavailable" es="Miniatura no disponible" />
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.miniatura}
                      alt={altMiniatura(p)}
                      width={400}
                      height={300}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setCaidas((c) => ({ ...c, [p.id]: true }))}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4 px-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className="t-etiqueta">{p.anio ?? ''}</span>
                    {p.duracion && <span className="t-ui t-suave text-[13px]">{p.duracion}</span>}
                  </div>
                  <h2 className="text-[22px] leading-tight">{p.titulo}</h2>
                  <p className="m-0 text-[15px] line-clamp-3">{p.descripcion}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.temas.slice(0, 3).map((t) => (
                      <span key={t} className="chip">{t}</span>
                    ))}
                    <a href={licenciaHttps(p.licencia_url)} className="chip bg-[color:var(--amarillo)]">{p.licencia}</a>
                  </div>
                  <p className="perforado m-0 mt-auto pt-3 t-ui font-bold">
                    <a href={p.url_original} rel="noopener noreferrer">Watch at Internet Archive</a>
                  </p>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
