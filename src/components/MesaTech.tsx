'use client';

import { useIdioma } from '@/lib/idioma';

import { useState } from 'react';
import { haceCuanto, useJSON } from '@/lib/vivo';
import { Bi } from './Bi';

type Item = { titulo: string; url: string; fuente: string; sitio?: string; categoria: string; fecha: string };
type Repo = { nombre: string; descripcion: string; estrellas: number; lenguaje: string | null; url: string; creado: string };

const CATEGORIAS: { id: string; en: string; es: string }[] = [
  { id: '', en: 'Everything', es: 'Todo' },
  { id: 'lab', en: 'From the labs', es: 'De los laboratorios' },
  { id: 'research', en: 'Research', es: 'Investigación' },
  { id: 'news', en: 'News', es: 'Noticias' },
  { id: 'tools', en: 'Tools', es: 'Herramientas' },
];

/** Solo enlaces http(s): lo que viene de feeds externos se trata como dato, nunca como HTML. */
const seguro = (u: string) => (/^https?:\/\//i.test(u) ? u : '#');

export function MesaTech() {
  const [cat, setCat] = useState('');
  const idioma = useIdioma();
  const noticias = useJSON<{ actualizado: string; items: Item[] }>(`/api/v1/tech?limit=60${cat ? `&categoria=${cat}` : ''}`);
  const repos = useJSON<{ actualizado: string; repos: Repo[] }>('/api/v1/tech/repos?limit=20');

  return (
    <div className="grid gap-12 lg:grid-cols-[1.35fr_1fr]">
      <section aria-labelledby="titulares">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 id="titulares" className="text-[32px] md:text-[44px]"><Bi en="Headlines" es="Titulares" /></h2>
          {noticias.estado === 'listo' && (
            <p className="t-ui t-suave m-0 text-[14px]"><Bi en="Updated" es="Actualizado" /> {haceCuanto(noticias.datos.actualizado, idioma)}</p>
          )}
        </div>
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {CATEGORIAS.map((c) => (
            <button key={c.id || 'todo'} type="button" onClick={() => setCat(c.id)} aria-pressed={cat === c.id}
              className={`chip min-h-[44px] cursor-pointer ${cat === c.id ? 'bg-[color:var(--tinta)] text-[color:var(--papel)]' : ''}`}>
              <Bi en={c.en} es={c.es} />
            </button>
          ))}
        </div>
        {noticias.estado === 'cargando' && <Bi as="p" className="t-ui t-suave" en="Fetching the latest…" es="Trayendo lo más reciente…" />}
        {noticias.estado === 'error' && <Bi as="p" className="t-ui" en="The tech desk is offline right now." es="La mesa tech no responde ahorita." />}
        {noticias.estado === 'listo' && noticias.datos.items.length === 0 && (
          <Bi as="p" className="t-ui" en="No headlines yet: the desk refreshes every six hours." es="Todavía no hay titulares: la mesa se actualiza cada seis horas." />
        )}
        {noticias.estado === 'listo' && noticias.datos.items.length > 0 && (
          <ol className="m-0 p-0 list-none border-t-2 border-[color:var(--tinta)]">
            {noticias.datos.items.map((n, i) => (
              <li key={`${n.url}-${i}`} className="grid gap-1 border-b-2 border-dashed border-[color-mix(in_srgb,var(--tinta)_30%,transparent)] py-3 sm:grid-cols-[150px_1fr] sm:gap-4">
                <span className="t-etiqueta pt-1 text-[12px]">{n.fuente}</span>
                <div className="min-w-0">
                  <a href={seguro(n.url)} rel="noopener noreferrer" className="t-ui text-[18px] font-bold leading-snug text-[color:var(--tinta)]">{n.titulo}</a>
                  <p className="t-ui t-suave m-0 text-[13px]">{haceCuanto(n.fecha, idioma)}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="repos">
        <h2 id="repos" className="text-[32px] md:text-[44px] mb-2"><Bi en="Rising repos" es="Repos en ascenso" /></h2>
        <Bi as="p" className="t-ui t-suave mt-0 mb-5 text-[15px]" en="Created in the last 30 days, most-starred first: agents, LLMs and MCP." es="Creados en los últimos 30 días, los de más estrellas primero: agentes, LLM y MCP." />
        {repos.estado === 'cargando' && <Bi as="p" className="t-ui t-suave" en="Counting stars…" es="Contando estrellas…" />}
        {repos.estado === 'error' && <Bi as="p" className="t-ui" en="Repos are offline right now." es="Los repos no responden ahorita." />}
        {repos.estado === 'listo' && repos.datos.repos.length === 0 && <Bi as="p" className="t-ui" en="No repos yet." es="Todavía no hay repos." />}
        {repos.estado === 'listo' && repos.datos.repos.length > 0 && (
          <ol className="m-0 p-0 list-none grid gap-3">
            {repos.datos.repos.map((r, i) => (
              <li key={r.url} className="boleto p-4 px-7">
                <div className="flex items-baseline justify-between gap-3">
                  <a href={seguro(r.url)} rel="noopener noreferrer" className="t-ui min-w-0 break-words text-[17px] font-bold">
                    <span className="t-suave">{String(i + 1).padStart(2, '0')} </span>{r.nombre}
                  </a>
                  <span className="t-ui shrink-0 text-[14px] font-bold" aria-label={`${r.estrellas} stars`}>★ {r.estrellas.toLocaleString('en-US')}</span>
                </div>
                {r.descripcion && <p className="m-0 mt-1 text-[16px]">{r.descripcion}</p>}
                {r.lenguaje && <p className="t-ui t-suave m-0 mt-1 text-[13px]">{r.lenguaje}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
