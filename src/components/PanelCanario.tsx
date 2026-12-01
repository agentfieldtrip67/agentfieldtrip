'use client';

import { useEffect, useState } from 'react';

import { pedirAdmin } from '@/lib/admin';
import { Bi } from './Bi';

type Revision = { revision: string; ok: boolean; detalle: string; desde: string; revisada: string; avisada: string | null };
type Canario = { estado: 'sin_datos' | 'ok' | 'mal'; cada_min: number; revisiones: Revision[] };

const NOMBRES: Record<string, [string, string]> = {
  plan: ['Rotation plan (weeks left)', 'Plan de rotación (semanas que le quedan)'],
  salas: ['Rooms open today', 'Salas abiertas hoy'],
  portada: ['Home page and its CSS', 'Portada y su CSS'],
  pieza: ['A piece answers in JSON', 'Una pieza responde en JSON'],
  d1: ['Database (D1)', 'Base de datos (D1)'],
  mcp: ['MCP lists its tools', 'El MCP lista sus herramientas'],
};

const CADA_MS = 30_000;
const hora = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC';

/**
 * Canario del museo: las revisiones internas de cada 15 minutos (worker/canario.ts) y desde cuándo está cada una como
 * está. Si algo falla, el Worker manda un correo; aquí se ve el estado. Se actualiza solo cada 30 s.
 */
export function PanelCanario({ llave }: { llave: string }) {
  const [datos, setDatos] = useState<Canario | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let vivo = true;
    const pedir = () =>
      pedirAdmin<Canario>(llave, 'canary').then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setDatos(r.datos);
          setFallo(false);
        } else setFallo(true);
      });
    void pedir();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void pedir();
    }, CADA_MS);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [llave]);

  const mal = datos?.revisiones.filter((r) => !r.ok).length ?? 0;
  return (
    <section aria-labelledby="h-canario" data-testid="canario">
      <h2 id="h-canario" className="text-[24px] mb-1"><Bi en="Canary" es="Canario" /></h2>
      <Bi
        as="p"
        className="t-ui t-suave m-0 mb-4 text-[14px]"
        en="The museum checks itself every 15 minutes and emails you if something breaks."
        es="El museo se revisa solo cada 15 minutos y te manda un correo si algo se rompe."
      />
      {fallo && !datos ? (
        <Bi as="p" className="t-ui m-0" en="Couldn't read the canary. It will try again in 30 seconds." es="No se pudo leer el canario. Lo vuelve a intentar en 30 segundos." />
      ) : !datos ? (
        <Bi as="p" className="t-ui t-suave m-0" en="Reading the canary…" es="Leyendo el canario…" />
      ) : datos.estado === 'sin_datos' ? (
        <div className="boleto p-4 px-6" role="status" data-testid="canario-sin-datos">
          <Bi
            as="p"
            className="m-0"
            en="No checks yet. The first one runs within 15 minutes of the next deploy."
            es="Todavía no hay revisiones. La primera corre dentro de los 15 minutos siguientes a la próxima publicación."
          />
        </div>
      ) : (
        <div className="boleto p-4 px-6">
          <p className="t-titulo text-[20px] m-0 mb-3" role="status" data-testid="canario-estado" data-estado={datos.estado}>
            {mal === 0 ? <Bi en="All checks pass" es="Todas las revisiones en orden" /> : <Bi en={`${mal} check(s) failing`} es={`${mal} revisión(es) fallando`} />}
          </p>
          <ul className="m-0 p-0 list-none grid gap-3" data-testid="canario-lista">
            {datos.revisiones.map((r) => {
              const n = NOMBRES[r.revision];
              return (
                <li key={r.revision} className="flex gap-3 items-start" data-revision={r.revision} data-ok={r.ok ? 'si' : 'no'}>
                  <span className="mt-[6px] inline-block w-3 h-3 shrink-0 rounded-full border-2 border-[color:var(--tinta)]" style={{ background: r.ok ? 'var(--verde)' : 'var(--rosa)' }} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="t-ui m-0 text-[16px]">
                      <strong>{n ? <Bi en={n[0]} es={n[1]} /> : r.revision}</strong>
                      <span className="chip ml-2">{r.ok ? <Bi en="OK" es="Bien" /> : <Bi en="Failing" es="Mal" />}</span>
                    </p>
                    <p className="t-ui t-suave m-0 text-[14px] break-words">{r.detalle}</p>
                    <p className="t-ui t-suave m-0 text-[13px] tabular-nums">
                      <Bi en={`Since ${hora(r.desde)} · checked ${hora(r.revisada)}`} es={`Desde ${hora(r.desde)} · revisada ${hora(r.revisada)}`} />
                      {r.avisada ? <Bi en={` · last email ${hora(r.avisada)}`} es={` · último correo ${hora(r.avisada)}`} /> : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
