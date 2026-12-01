import type { ReactNode } from 'react';
import Link from '@/components/Enlace';
import { zona, type IdZona } from '@/lib/parque';
import { Bi } from './Bi';
import { Fachada, T } from './Fachada';

type Texto = { en: string; es: string };

/**
 * Portada de cada edificio del parque: entrar a una zona se siente como cruzar su puerta.
 * Fachada de cartón de la maqueta, terreno en la tinta de la zona, qué hay adentro y «volver al parque».
 * Es el único <h1> de la página.
 */
export function PortadaZona({
  id,
  intro,
  adentro,
  children,
}: {
  id: IdZona;
  intro: Texto;
  /** Lo que hay adentro. Un texto puede llevar una <Cuenta> que el Worker pone al día (por eso acepta nodos y `clave`). */
  adentro: { en: ReactNode; es: ReactNode; clave?: string }[];
  children?: ReactNode;
}) {
  const z = zona(id);
  return (
    <header
      className="portada-zona relative overflow-hidden border-b-2 border-[color:var(--tinta)]"
      style={{ ['--zona' as string]: z.tinta }}
      aria-labelledby={`zona-${z.id}`}
    >
      <div className="contenedor pt-5">
        <Link href="/map" className="t-ui inline-flex min-h-[44px] items-center gap-2 text-[15px] font-semibold text-[color:var(--tinta)] no-underline hover:underline">
          <span aria-hidden="true">←</span>
          <Bi en="Back to the park" es="Volver al parque" />
        </Link>
      </div>

      <div className="contenedor grid items-end gap-x-10 gap-y-4 pb-10 md:grid-cols-[minmax(0,1fr)_minmax(220px,340px)]">
        <div className="order-2 md:order-1">
          <p className="t-etiqueta m-0 flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-full border-2 border-[color:var(--tinta)] bg-[color:var(--zona)] t-titulo text-[14px] tracking-normal">{z.n}</span>
            <Bi en="Building" es="Edificio" />
            <span aria-hidden="true">·</span>
            <Bi en="Agent Field Trip park" es="Parque Agent Field Trip" />
          </p>
          <h1 id={`zona-${z.id}`} className="mt-3 text-[48px] sm:text-[64px] md:text-[88px]">
            <Bi en={z.nombre.en} es={z.nombre.es} />
          </h1>
          <Bi as="p" className="lectura mt-4 text-[19px] md:text-[20px]" en={intro.en} es={intro.es} />
          {adentro.length > 0 && (
            <div className="mt-5">
              <p className="t-ui m-0 mb-2 text-[14px] font-bold uppercase tracking-[0.08em]">
                <Bi en="Inside" es="Adentro" />
              </p>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {adentro.map((a) => (
                  <li key={a.clave ?? String(a.en)} className="chip bg-[color:var(--papel)] text-[14px]"><Bi en={a.en} es={a.es} /></li>
                ))}
              </ul>
            </div>
          )}
          {children && <div className="mt-5">{children}</div>}
        </div>

        <figure className="order-1 m-0 justify-self-center md:order-2 md:justify-self-end" aria-hidden="true">
          <svg viewBox="-80 -140 160 172" className="h-[150px] w-auto md:h-[250px]">
            <ellipse cx={10} cy={4} rx={70} ry={14} fill={T} opacity={0.18} />
            <rect x={-74} y={0} width={148} height={10} rx={2} fill="#d9cfb8" stroke={T} strokeWidth={1.5} />
            <g className="portada-fachada">
              <Fachada id={z.id} color={z.tinta} />
            </g>
          </svg>
        </figure>
      </div>
    </header>
  );
}
