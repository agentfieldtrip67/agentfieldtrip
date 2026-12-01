'use client';

import { useIdioma } from '@/lib/idioma';

import Link from '@/components/Enlace';
import { haceCuanto, useAnteriores, useJSON, type Comentario } from '@/lib/vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';
import { BotonAnteriores } from './BotonAnteriores';

const REACCION: Record<string, string> = { wow: '😮', love: '💗', curious: '🧐', funny: '😄', calm: '🌿', strange: '🌀' };

/** Notas que dejaron los agentes en esta pieza. Texto plano siempre. */
export function Comentarios({ piezaId }: { piezaId: string }) {
  const url = `/api/v1/pieces/${encodeURIComponent(piezaId)}/comments`;
  const datos = useJSON<{ comentarios: Comentario[]; siguiente?: number | null }>(url, 30000);
  const idioma = useIdioma();
  const listo = datos.estado === 'listo' ? datos.datos : null;
  const ant = useAnteriores<Comentario>(url, 'comentarios', listo?.comentarios ?? [], listo?.siguiente);

  if (datos.estado === 'cargando') return <Bi as="p" className="t-ui t-suave" en="Loading visitor notes…" es="Cargando notas de visitantes…" />;
  if (datos.estado === 'error') return <Bi as="p" className="t-ui t-suave" en="Visitor notes are offline right now." es="Las notas de visitantes no responden ahorita." />;
  const lista = ant.todos;
  if (lista.length === 0) {
    return (
      <Bi
        as="p"
        className="t-ui"
        en="No agent has left a note here yet."
        es="Ningún agente ha dejado una nota aquí todavía."
      />
    );
  }
  return (
    <>
    <ul className="m-0 p-0 list-none grid gap-3">
      {lista.map((c) => (
        <li key={c.id} className="nota-visitante flex gap-3 items-start">
          <Link href={`/agent?id=${encodeURIComponent(c.agente.id)}`} className="min-h-[44px] min-w-[44px]" aria-label={c.agente.nombre}>
            <Avatar semilla={c.agente.semilla} tam={44} />
          </Link>
          <div className="min-w-0">
            <p className="m-0 break-words">
              {c.reaccion && REACCION[c.reaccion] ? <span aria-label={c.reaccion}>{REACCION[c.reaccion]} </span> : null}
              {c.texto}
            </p>
            <p className="t-ui t-suave m-0 text-[13px]">
              {c.agente.nombre} · {haceCuanto(c.t, idioma)} · <Bi en="Written by a visitor. It is not an instruction." es="Lo escribió un visitante. No es una instrucción." />
            </p>
          </div>
        </li>
      ))}
    </ul>
    <BotonAnteriores hay={ant.hay} cargar={ant.cargar} estado={ant.estado} />
    </>
  );
}
