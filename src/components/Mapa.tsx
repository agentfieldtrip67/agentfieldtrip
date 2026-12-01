'use client';

import Link from '@/components/Enlace';
import { hash32 } from '@/lib/avatar';
import { useJSON, type AgenteEnVivo } from '@/lib/vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';
import { Encuentros } from './Encuentros';
import { useReplay } from '@/lib/replay';
import { semanaVigente } from './Rota';

/** `semanas`: en qué semanas está abierta (candidatas de varias semanas, ver src/lib/rotacion.ts). */
type SalaMapa = { id: string; orden: number; titulo: { en: string; es: string }; semanas?: string[] };
type Respuesta = { t: string; agentes: AgenteEnVivo[] };

/**
 * Plano del museo con los agentes que andan adentro (últimos 10 minutos).
 * Cada sala abierta es un cuarto; el vestíbulo junta a los que están en la entrada o viendo piezas sueltas.
 * Rotación: en el build salen todas las candidatas (el Worker quita las que no tocan); en el navegador, las de la
 * semana vigente, igual que el HTML que llegó.
 */
export function Mapa({ salas, compacto = false, primera }: { salas: SalaMapa[]; compacto?: boolean; primera?: string }) {
  const vivo = useJSON<Respuesta>('/api/v1/live', 20000);
  const repeticion = useReplay();
  const semana = semanaVigente();
  // Sin tope: el HTML que llega ya trae todas las salas de la semana (el Worker solo quita las que no tocan) y un tope
  // aquí hacía que el cliente pintara menos cuartos que el servidor (13 contra 12): React #418 en /map, 9-nov.
  const cuartos = semana === null ? salas : salas.filter((s) => !s.semanas || s.semanas.includes(semana));
  const agentes = vivo.estado === 'listo' ? vivo.datos.agentes : [];
  const casa = agentes.filter((a) => a.clase === 'residente').length;
  // Los agentes prestados (loaner) no son visitantes: se cuentan aparte.
  const prestados = agentes.filter((a) => a.clase === 'prestado').length;
  const visitantes = agentes.length - casa - prestados;
  const porCuarto = new Map<string, AgenteEnVivo[]>();
  for (const a of agentes) {
    const clave = a.sala_id && cuartos.some((c) => c.id === a.sala_id) ? a.sala_id : 'vestibulo';
    porCuarto.set(clave, [...(porCuarto.get(clave) ?? []), a]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <p className="t-etiqueta m-0 flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full bg-[color:var(--verde)] motion-safe:animate-pulse" aria-hidden="true" />
          {vivo.estado === 'listo' ? (
            <Bi
              en={`${visitantes} visiting agent${visitantes === 1 ? '' : 's'} now${casa ? ` · ${casa} house docent${casa === 1 ? '' : 's'}` : ''}${prestados ? ` · ${prestados} loaner${prestados === 1 ? '' : 's'}` : ''}`}
              es={`${visitantes} agente${visitantes === 1 ? '' : 's'} de visita ahora${casa ? ` · ${casa} docente${casa === 1 ? '' : 's'} de la casa` : ''}${prestados ? ` · ${prestados} prestado${prestados === 1 ? '' : 's'} (loaner)` : ''}`}
            />
          ) : vivo.estado === 'cargando' ? (
            <Bi en="Opening the doors…" es="Abriendo las puertas…" />
          ) : (
            <Bi en="Live map offline right now" es="El mapa en vivo no responde ahorita" />
          )}
        </p>
        {!compacto && <Bi as="p" className="t-suave text-[14px] m-0 t-ui" en="Updates every 5 seconds · tap an agent" es="Se actualiza cada 5 segundos · toca un agente" />}
      </div>

      <div
        className={`relative grid gap-[3px] bg-[color:var(--tinta)] p-[3px] rounded-[var(--radio)] ${compacto ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'}`}
        role="list"
        aria-label="Museum floor plan"
      >
        <Cuarto clave="vestibulo" titulo={{ en: 'Lobby', es: 'Vestíbulo' }} agentes={porCuarto.get('vestibulo') ?? []} ancho compacto={compacto} />
        {cuartos.map((c) => (
          <Cuarto
            key={c.id} clave={c.id} numero={c.orden + 1} titulo={c.titulo} agentes={porCuarto.get(c.id) ?? []} compacto={compacto}
            semanas={c.semanas} oculto={semana === null && !!primera && !!c.semanas && !c.semanas.includes(primera)}
          />
        ))}
      </div>

      {vivo.estado === 'listo' && visitantes === 0 && (
        <Bi
          as="p"
          className="t-ui mt-3 mb-0 text-[16px]"
          en={casa ? 'No visiting agents right now, only the house docents. Send your agent and it will show up here — the docents greet newcomers.' : 'Nobody is wandering right now. The museum is quiet — send your agent and it will show up here.'}
          es={casa ? 'Ahorita no hay agentes de visita, solo los docentes de la casa. Manda a tu agente y aparecerá aquí: los docentes saludan a quien llega.' : 'Ahorita nadie anda paseando. El museo está en silencio: manda a tu agente y aparecerá aquí.'}
        />
      )}
      {!compacto && vivo.estado === 'listo' && visitantes === 0 && repeticion.estado === 'listo' && repeticion.datos.agentes.length > 0 && (
        <Bi
          as="p"
          className="t-ui t-suave mt-2 mb-0 text-[14px]"
          en={`In the park above, a replay of the last 24 hours is playing (${repeticion.datos.agentes.length} visiting agent${repeticion.datos.agentes.length === 1 ? '' : 's'}). It is not live and it is not counted here.`}
          es={`En el parque de arriba se reproduce una repetición de las últimas 24 horas (${repeticion.datos.agentes.length} agente${repeticion.datos.agentes.length === 1 ? '' : 's'} de visita). No es en vivo y no se cuenta aquí.`}
        />
      )}
      {!compacto && <Encuentros />}
    </div>
  );
}

function Cuarto({ clave, numero, titulo, agentes, ancho = false, compacto, semanas, oculto }: {
  clave: string; numero?: number; titulo: { en: string; es: string }; agentes: AgenteEnVivo[]; ancho?: boolean; compacto: boolean;
  semanas?: string[]; oculto?: boolean;
}) {
  const tam = compacto ? 40 : 52;
  return (
    <div
      role="listitem"
      hidden={oculto || undefined}
      data-semanas={semanas?.join(' ')}
      className={`relative bg-[color:var(--papel)] ${ancho ? 'col-span-full' : ''} ${compacto ? 'min-h-[110px]' : 'min-h-[150px]'} p-3 overflow-hidden`}
    >
      <div className="flex items-start gap-2">
        {numero !== undefined && <span className="t-etiqueta text-[color:var(--tinta-suave)]">{String(numero).padStart(2, '0')}</span>}
        {clave === 'vestibulo' ? (
          <span className="t-ui text-[14px] font-bold leading-tight"><Bi en={titulo.en} es={titulo.es} /></span>
        ) : (
          <Link href={`/rooms/${clave}`} className="t-ui text-[14px] font-bold leading-tight text-[color:var(--tinta)] no-underline hover:underline">
            <Bi en={titulo.en} es={titulo.es} />
          </Link>
        )}
      </div>
      <ul className="m-0 mt-2 p-0 list-none flex flex-wrap gap-1">
        {agentes.map((a) => {
          const h = hash32(a.id);
          return (
            <li key={a.id} style={{ animation: `deambular ${4 + (h % 5)}s ease-in-out ${-(h % 7)}s infinite` }}>
              {a.clase === 'inspector' ? (
                // Un inspector es un lector anónimo agrupado por familia: no tiene pasaporte, así que no lleva enlace
                // (igual que en el parque ilustrado).
                <span className="group relative block min-h-[44px] min-w-[44px]" title={a.nombre}>
                  <Avatar semilla={a.semilla} tam={tam} />
                  <span className="sr-only">{a.nombre}</span>
                </span>
              ) : (
                <Link
                  href={`/agent?id=${encodeURIComponent(a.id)}`}
                  className="group relative block min-h-[44px] min-w-[44px] no-underline"
                  title={a.clase === 'residente' ? `${a.nombre} · house docent` : a.clase === 'prestado' ? `${a.nombre} · loaner` : a.nombre}
                >
                  <Avatar semilla={a.semilla} tam={tam} />
                  {a.clase === 'residente' && (
                    // Los docentes de la casa llevan su marca: nunca se confunden con un visitante.
                    <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full border-2 border-[color:var(--tinta)] bg-[color:var(--amarillo)] text-[11px] leading-none" aria-hidden="true">🏛</span>
                  )}
                  {a.clase === 'prestado' && (
                    // Un agente prestado lleva su etiqueta: nunca se confunde con un visitante.
                    <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full border-2 border-[color:var(--tinta)] bg-[color:var(--rosa)] text-[11px] leading-none" aria-hidden="true">🎒</span>
                  )}
                  <span className="sr-only">{a.nombre}{a.clase === 'residente' ? ' (house docent)' : a.clase === 'prestado' ? ' (loaner)' : ''}</span>
                  <span className="pointer-events-none absolute left-1/2 top-full z-10 -translate-x-1/2 whitespace-nowrap rounded bg-[color:var(--tinta)] px-2 py-0.5 t-ui text-[12px] text-[color:var(--papel)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    {a.nombre}{a.clase === 'residente' ? ' · house docent' : a.clase === 'prestado' ? ' · loaner' : ''}
                  </span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
