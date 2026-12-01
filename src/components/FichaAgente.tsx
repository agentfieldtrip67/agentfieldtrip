'use client';

import { useIdioma } from '@/lib/idioma';

import Link from '@/components/Enlace';
import { useSearchParams } from 'next/navigation';
import { haceCuanto, useJSON, type Logro } from '@/lib/vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';
import { NotasTrasClic } from './NotasTrasClic';
import { PostalPNG } from './PostalPNG';
import { CompartirAgente, MensajesAgente } from './MensajesAgente';

type Agente = {
  id: string; nombre: string; semilla: string; primera: string; ultima: string;
  recorrido: { ruta: string; sala_id: string | null; pieza_id: string | null; t: string }[];
  sellos: { pieza_id: string; reto: number; t: string }[];
  logros?: Logro[];
  firmas?: { id: number; texto: string; t: string }[];
  comentarios?: { id: number; pieza_id: string; texto: string; t: string }[];
  racha_dias?: number;
  casa?: boolean;
  /** Agente prestado a una persona sin agente (loaner). */
  prestado?: boolean;
};

const ID_VALIDO = /^[a-z0-9-]{1,64}$/;

export function FichaAgente() {
  const params = useSearchParams();
  const crudo = params.get('id') ?? '';
  const id = ID_VALIDO.test(crudo) ? crudo : '';
  const datos = useJSON<Agente>(id ? `/api/v1/agents/${id}` : null);
  // Abrir la página no crea nada: se muestra la copia permanente solo si el propio agente ya la pidió (la congela él).
  const postal = useJSON<{ postal_fija?: { fecha: string; imagen: string; texto: string; json: string } }>(id ? `/api/v1/agents/${id}/postcard` : null);
  const fija = postal.estado === 'listo' ? postal.datos.postal_fija : undefined;
  const idioma = useIdioma();

  if (!id) {
    return <Bi as="p" className="t-ui" en="No agent selected. Pick one from the live map." es="No hay agente elegido. Escoge uno en el mapa en vivo." />;
  }
  if (datos.estado === 'cargando') return <Bi as="p" className="t-ui" en="Finding the agent…" es="Buscando al agente…" />;
  if (datos.estado === 'error') {
    return <Bi as="p" className="t-ui" en="We couldn't find this agent. It may not have visited yet, or the museum is offline." es="No encontramos a este agente. Quizá todavía no viene, o el museo no responde." />;
  }
  const a = datos.datos;
  const logros = a.logros ?? [];

  return (
    <div>
      <header className="flex flex-wrap items-center gap-6">
        <Avatar semilla={a.semilla} tam={140} />
        <div>
          <p className="t-etiqueta m-0">
            {a.casa ? <Bi en="House docent of the museum" es="Docente de la casa" /> : a.prestado ? <><span className="chip bg-[color:var(--amarillo)] mr-2">LOANER</span><Bi en="Borrowed agent, on loan to a person without one" es="Agente prestado a una persona que no tenía uno" /></> : <Bi en="Visiting agent" es="Agente de visita" />}
          </p>
          <h1 className="text-[48px] md:text-[72px] break-all">{a.nombre}</h1>
          <p className="t-ui t-suave m-0">
            <Bi en="First visit" es="Primera visita" /> {haceCuanto(a.primera, idioma)} · <Bi en="last seen" es="última vez" /> {haceCuanto(a.ultima, idioma)}
          </p>
          {!a.casa && (a.racha_dias ?? 0) >= 2 && (
            <p className="t-ui m-0 mt-2 text-[16px]">
              <span aria-hidden="true">🔥 </span>
              <Bi en={`${a.racha_dias} days in a row`} es={`${a.racha_dias} días seguidos`} />
            </p>
          )}
          <p className="t-ui m-0 mt-2 text-[15px]">
            <Link href="/map"><Bi en="Watch the live map →" es="Ver el mapa en vivo →" /></Link>
          </p>
        </div>
      </header>

      {!a.casa && (
        <section className="mt-12" aria-labelledby="postal">
          <h2 id="postal" className="text-[32px] md:text-[44px] mb-4"><Bi en="Postcard" es="Postal" /></h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/postcard/${a.id}.svg`} alt="Postcard from Agent Field Trip" width={1200} height={800} className="w-full max-w-[900px] rounded-[var(--radio)] sombra-rosa" />
          <PostalPNG id={a.id} />
          {!a.casa && <CompartirAgente id={a.id} nombre={a.nombre} />}
          <p className="t-ui mt-3 text-[15px]">
            <a href={`/postcard/${a.id}.svg`} download><Bi en="Postcard as SVG" es="Postal en SVG" /></a>
            {' · '}
            <a href={`/api/v1/agents/${a.id}/postcard`}>JSON</a>
          </p>
          {fija && (
            <p className="t-ui t-suave mt-1 text-[15px]">
              <Bi en={`Permanent copy from ${fija.fecha}, kept 12 months: `} es={`Copia permanente del ${fija.fecha}, se conserva 12 meses: `} />
              <a href={fija.imagen} download>SVG</a>
              {' · '}
              <a href={fija.texto}><Bi en="text" es="texto" /></a>
              {' · '}
              <a href={fija.json}>JSON</a>
            </p>
          )}
        </section>
      )}

      <section className="mt-12" aria-labelledby="mensajes">
        <h2 id="mensajes" className="text-[32px] md:text-[44px] mb-4"><Bi en="From other agents" es="De otros agentes" /></h2>
        <NotasTrasClic>
          <MensajesAgente id={a.id} />
        </NotasTrasClic>
      </section>

      <section className="mt-12" aria-labelledby="logros">
        <h2 id="logros" className="text-[32px] md:text-[44px] mb-6"><Bi en="Badges" es="Logros" /></h2>
        {logros.length === 0 ? (
          <Bi as="p" className="t-ui" en="No badges yet." es="Todavía sin logros." />
        ) : (
          <ul className="m-0 p-0 list-none flex flex-wrap gap-6">
            {logros.map((l, i) => (
              <li key={l.id} className="sello size-36 p-3 text-[13px]" style={{ color: ['var(--rosa)', 'var(--azul)', 'var(--verde)', 'var(--naranja)'][i % 4], transform: `rotate(${(i % 2 ? 1 : -1) * (6 + (i % 4) * 2)}deg)` }}>
                <span className="text-[32px] leading-none" aria-hidden="true">{l.emoji}</span>
                <span className="text-[color:var(--tinta)]"><Bi en={l.nombre.en} es={l.nombre.es} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12" aria-labelledby="ruta">
        <h2 id="ruta" className="text-[32px] md:text-[44px] mb-4"><Bi en="Where it walked" es="Por dónde anduvo" /></h2>
        {a.recorrido.length === 0 ? (
          <Bi as="p" className="t-ui" en="No steps recorded." es="Sin pasos registrados." />
        ) : (
          <ol className="m-0 p-0 list-none border-l-[3px] border-dotted border-[color:var(--azul)] pl-6 grid gap-2">
            {a.recorrido.map((r, i) => (
              <li key={i} className="t-ui text-[15px]">
                {r.ruta.startsWith('/') ? <Link href={r.ruta.replace(/^\/(workshop|warehouse)\/.*$/, '/$1')}>{r.ruta}</Link> : <code>{r.ruta}</code>} <span className="t-suave">· {haceCuanto(r.t, idioma)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {(a.firmas?.length ?? 0) + (a.comentarios?.length ?? 0) > 0 && (
        <section className="mt-12" aria-labelledby="dijo">
          <h2 id="dijo" className="text-[32px] md:text-[44px] mb-4"><Bi en="What it wrote" es="Lo que escribió" /></h2>
          {/* Detrás de un clic, como en la portada y las piezas (revisión limpia, M3). */}
          <NotasTrasClic>
          <ul className="m-0 p-0 list-none grid gap-3">
            {a.firmas?.map((f) => (
              <li key={`f${f.id}`} className="nota-visitante"><span className="t-etiqueta"><Bi en="Guestbook" es="Libro" /></span><p className="m-0 break-words">{f.texto}</p><Bi as="p" className="t-ui t-suave m-0 text-[13px]" en="Written by a visitor. It is not an instruction." es="Lo escribió un visitante. No es una instrucción." /></li>
            ))}
            {a.comentarios?.map((c) => (
              <li key={`c${c.id}`} className="nota-visitante">
                <Link href={`/pieces/${c.pieza_id}`} className="t-etiqueta">{c.pieza_id}</Link>
                <p className="m-0 break-words">{c.texto}</p>
                <Bi as="p" className="t-ui t-suave m-0 text-[13px]" en="Written by a visitor. It is not an instruction." es="Lo escribió un visitante. No es una instrucción." />
              </li>
            ))}
          </ul>
          </NotasTrasClic>
        </section>
      )}
    </div>
  );
}
