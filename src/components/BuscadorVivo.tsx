'use client';

import { useState, type FormEvent } from 'react';
import { TIPOS, imagenPermitida, type TipoMaterial } from '@/lib/acervo-vivo';
import { Bi } from './Bi';

type Resultado = {
  id: string; fuente: string; fuente_nombre: string; tipo: TipoMaterial; titulo: string; autor?: string; fecha?: string;
  licencia: string; licencia_url: string; url_original: string; imagen_url?: string; aviso_licencia?: string;
};
type Fuente = { id: string; nombre: string; estado: 'ok' | 'tiempo' | 'error' | 'sin_llave' | 'omitida' | 'cuota'; n: number };
type Respuesta = { consulta: string; resultados: Resultado[]; fuentes: Fuente[]; aviso: string };
type Estado = { fase: 'quieto' } | { fase: 'buscando' } | { fase: 'listo'; r: Respuesta } | { fase: 'error'; msg: { en: string; es: string } };

const ESTADO_FUENTE: Record<Fuente['estado'], { en: string; es: string }> = {
  ok: { en: 'answered', es: 'respondió' },
  tiempo: { en: 'too slow', es: 'tardó demasiado' },
  error: { en: 'failed', es: 'falló' },
  sin_llave: { en: 'not connected yet', es: 'sin conectar todavía' },
  omitida: { en: 'skipped', es: 'omitida' },
  cuota: { en: 'resting (quota)', es: 'en pausa (cuota)' },
};

/**
 * Búsqueda en vivo en los acervos abiertos (GET /api/v1/search). Solo trae dominio público, CC0 y obras del
 * gobierno de EUA. Los títulos vienen de las fuentes: se muestran como texto plano, nunca como HTML.
 */
export function BuscadorVivo({ tipoInicial, id = 'buscador' }: { tipoInicial?: TipoMaterial; id?: string }) {
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState<TipoMaterial | ''>(tipoInicial ?? '');
  const [estado, setEstado] = useState<Estado>({ fase: 'quieto' });

  async function buscar(consulta: string, t: TipoMaterial | '') {
    if (!consulta.trim()) return;
    setEstado({ fase: 'buscando' });
    try {
      const qs = new URLSearchParams({ q: consulta.trim(), limit: '24' });
      if (t) qs.set('tipo', t);
      const r = await fetch(`/api/v1/search?${qs}`, { headers: { Accept: 'application/json' } });
      if (r.status === 429) {
        setEstado({ fase: 'error', msg: { en: 'Too many searches in a minute. Wait a moment and try again.', es: 'Demasiadas búsquedas en un minuto. Espera un momento y vuelve a intentar.' } });
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      setEstado({ fase: 'listo', r: (await r.json()) as Respuesta });
    } catch {
      setEstado({ fase: 'error', msg: { en: 'The search is not answering right now. Try again in a moment.', es: 'La búsqueda no responde ahorita. Intenta en un momento.' } });
    }
  }
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    buscar(q, tipo);
  };
  const ejemplo = TIPOS.find((x) => x.id === tipo)?.ejemplo ?? 'lighthouse';

  return (
    <div className="grid gap-5">
      <form onSubmit={enviar} role="search" className="grid gap-3" aria-label="Live search / Búsqueda en vivo">
        <label htmlFor={`${id}-q`} className="t-ui text-[15px] font-bold">
          <Bi en="What are you looking for? (English finds the most)" es="¿Qué buscas? (en inglés encuentra más)" />
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={`${id}-q`}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={100}
            placeholder={ejemplo}
            className="min-h-[48px] min-w-0 flex-1 basis-[14rem] rounded-[var(--radio)] border-2 border-[color:var(--tinta)] bg-[color:var(--papel)] px-3 text-[16px]"
          />
          <button type="submit" className="boton boton-tinta" disabled={estado.fase === 'buscando'}>
            <Bi en="Search" es="Buscar" />
          </button>
        </div>
        <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend className="t-ui mb-2 text-[14px] font-bold"><Bi en="Material" es="Material" /></legend>
          {[{ id: '' as const, nombre: { en: 'Everything', es: 'Todo' } }, ...TIPOS].map((t) => (
            <label key={t.id || 'todo'} className={`caja-tipo ${tipo === t.id ? 'caja-tipo-activa' : ''}`}>
              <input type="radio" name={`${id}-tipo`} value={t.id} checked={tipo === t.id} onChange={() => setTipo(t.id)} className="sr-only" />
              <Bi en={t.nombre.en} es={t.nombre.es} />
            </label>
          ))}
        </fieldset>
      </form>

      <div aria-live="polite">
        {estado.fase === 'quieto' && (
          <Bi as="p" className="t-ui t-suave m-0" en="Every result is public domain, CC0 or a US government work, with a link to its original record." es="Cada resultado es de dominio público, CC0 u obra del gobierno de EUA, con enlace a su registro original." />
        )}
        {estado.fase === 'buscando' && <Bi as="p" className="t-ui m-0" en="Asking the collections…" es="Preguntando a los acervos…" />}
        {estado.fase === 'error' && <Bi as="p" className="t-ui m-0" en={estado.msg.en} es={estado.msg.es} />}
        {estado.fase === 'listo' && <Resultados r={estado.r} />}
      </div>
    </div>
  );
}

function Resultados({ r }: { r: Respuesta }) {
  const respondieron = r.fuentes.filter((f) => f.estado === 'ok');
  return (
    <div className="grid gap-5">
      <details className="t-ui text-[14px]">
        <summary className="cursor-pointer min-h-[44px] content-center">
          <Bi
            en={`${r.resultados.length} results · ${respondieron.length} of ${r.fuentes.length} collections answered`}
            es={`${r.resultados.length} resultados · respondieron ${respondieron.length} de ${r.fuentes.length} acervos`}
          />
        </summary>
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
          {r.fuentes.map((f) => (
            <li key={f.id} className={`chip ${f.estado === 'ok' ? '' : 'opacity-70'}`}>
              {f.nombre}: <Bi en={f.estado === 'ok' ? `${f.n}` : ESTADO_FUENTE[f.estado].en} es={f.estado === 'ok' ? `${f.n}` : ESTADO_FUENTE[f.estado].es} />
            </li>
          ))}
        </ul>
      </details>
      {r.resultados.length === 0 ? (
        <div className="boleto p-6 px-8">
          <Bi as="p" className="t-titulo m-0 mb-2 text-[22px]" en="Nothing public-domain came back." es="No volvió nada de dominio público." />
          <Bi as="p" className="m-0" en="Try a simpler word in English (ship, owl, map) or another material." es="Prueba una palabra más sencilla en inglés (ship, owl, map) u otro material." />
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {r.resultados.map((x) => (
            <li key={x.id} className="etiqueta-inventario">
              <a href={x.url_original} rel="noopener noreferrer nofollow" target="_blank" className="block no-underline text-[color:var(--tinta)]">
                <div className="miniatura">
                  {imagenPermitida(x.imagen_url) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={x.imagen_url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="imagen-pieza h-full w-full object-cover" />
                  ) : (
                    <span className="t-ui t-suave text-[13px]">{x.tipo}</span>
                  )}
                </div>
                <p className="t-ui m-0 mt-3 text-[16px] font-bold leading-snug break-words">{x.titulo}</p>
                {(x.autor || x.fecha) && <p className="m-0 mt-1 text-[14px] t-suave break-words">{[x.autor, x.fecha].filter(Boolean).join(' · ')}</p>}
              </a>
              <p className="t-ui m-0 mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="chip bg-[color:var(--amarillo)]">{x.licencia}</span>
                <span className="t-suave">{x.fuente_nombre}</span>
              </p>
              {x.aviso_licencia && <p className="m-0 mt-1 text-[13px] t-suave">{x.aviso_licencia}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="t-ui t-suave m-0 text-[13px]">{r.aviso}</p>
    </div>
  );
}
