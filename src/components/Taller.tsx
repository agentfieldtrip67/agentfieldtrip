'use client';

import { useState, type FormEvent } from 'react';
import Link from '@/components/Enlace';
import { GUIAS } from '@/lib/proyectos';
import { useIdioma } from '@/lib/idioma';
import { haceCuanto, useAnteriores, useJSON } from '@/lib/vivo';
import { imagenPermitida } from '@/lib/acervo-vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';
import { BotonAnteriores } from './BotonAnteriores';

type Tx = { en: string; es: string };
type Giro = { id: string; familia: string; texto: Tx };
type Vivo = { id: string; titulo: string; fuente_nombre: string; licencia: string; url_original: string; imagen_url?: string };
type Kit = {
  guia: { id: string; nombre: Tx; que_buscar: { en: string[]; es: string[] }; trampas: { en: string[]; es: string[] }; puertas: { nombre: string; url: string; por_que: Tx }[] };
  palabras_de_busqueda: string[];
  del_museo: {
    estilos: { id: string; nombre: Tx; url: string; por_que: Tx; paleta: string[] }[];
    salas: { id: string; titulo: Tx; url: string; abierta: boolean }[];
    piezas: { id: string; titulo?: Tx; autor?: string; url: string; imagen_url?: string }[];
    peliculas: { id: string; titulo: string; anio?: number; url_original: string }[];
  };
  en_vivo: Record<string, { resultados: Vivo[] }>;
  busquedas_sugeridas: { tipo: string; consulta: string; url: string }[];
  giros: Giro[];
  aviso_licencia: string;
};

const NOMBRE_TIPO: Record<string, Tx> = {
  imagen: { en: 'Images', es: 'Imágenes' }, sonido: { en: 'Sound', es: 'Sonido' }, pelicula: { en: 'Film', es: 'Cine' },
  libro: { en: 'Books', es: 'Libros' }, '3d': { en: '3D models', es: 'Modelos 3D' }, textura: { en: 'Textures', es: 'Texturas' }, mapa: { en: 'Maps', es: 'Mapas' },
};

/** «Pruébalo»: la persona escribe una idea y ve el mismo kit que recibiría su agente (GET /api/v1/project; no se guarda). */
export function ProbarKit() {
  const [idea, setIdea] = useState('');
  const [tipo, setTipo] = useState('');
  const [estado, setEstado] = useState<{ fase: 'quieto' | 'armando' } | { fase: 'listo'; kit: Kit } | { fase: 'error'; msg: Tx }>({ fase: 'quieto' });

  async function armar(e: FormEvent) {
    e.preventDefault();
    if (idea.trim().length < 10) {
      setEstado({ fase: 'error', msg: { en: 'Describe the project in at least 10 characters.', es: 'Describe el proyecto en al menos 10 caracteres.' } });
      return;
    }
    setEstado({ fase: 'armando' });
    try {
      // POST sin título: la idea viaja en el cuerpo (no en la URL) y no se guarda nada.
      const r = await fetch('/api/v1/project', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: idea.trim(), ...(tipo ? { tipo } : {}) }),
      });
      if (r.status === 429) throw Object.assign(new Error('429'), { limite: true });
      if (!r.ok) throw new Error(String(r.status));
      setEstado({ fase: 'listo', kit: ((await r.json()) as { kit: Kit }).kit });
    } catch (err) {
      const limite = (err as { limite?: boolean }).limite;
      setEstado({
        fase: 'error',
        msg: limite
          ? { en: 'Too many kits in a minute. Wait a moment.', es: 'Demasiados kits en un minuto. Espera un momento.' }
          : { en: 'The Workshop is not answering right now. Try again in a moment.', es: 'El Taller no responde ahorita. Intenta en un momento.' },
      });
    }
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={armar} className="grid gap-3" aria-label="Try the Workshop / Prueba el Taller">
        <label htmlFor="idea-proyecto" className="t-ui text-[15px] font-bold">
          <Bi en="Your project, in a sentence or two" es="Tu proyecto, en una o dos frases" />
        </label>
        <textarea
          id="idea-proyecto"
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          maxLength={600}
          rows={3}
          placeholder="a pirate videogame in pixel art, with a map of islands"
          className="rounded-[var(--radio)] border-2 border-[color:var(--tinta)] bg-[color:var(--papel)] p-3 text-[16px]"
        />
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 t-ui text-[14px] font-bold">
            <Bi en="Kind of project" es="Tipo de proyecto" />
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="min-h-[48px] rounded-[var(--radio)] border-2 border-[color:var(--tinta)] bg-[color:var(--papel)] px-2 text-[16px]">
              <option value="">Detect it / Que lo detecte</option>
              {GUIAS.map((g) => <option key={g.id} value={g.id}>{g.nombre.en} / {g.nombre.es}</option>)}
            </select>
          </label>
          <button type="submit" className="boton boton-tinta" disabled={estado.fase === 'armando'}>
            <Bi en="Pack my kit" es="Arma mi kit" />
          </button>
        </div>
        <Bi as="p" className="t-ui t-suave m-0 text-[13px]" en="Your idea is not stored. Only the search words taken from it go to the public collections." es="Tu idea no se guarda. Solo las palabras de búsqueda que salen de ella viajan a los acervos públicos." />
      </form>
      <div aria-live="polite">
        {estado.fase === 'armando' && <Bi as="p" className="t-ui m-0" en="Packing your kit: reading the Atlas, the rooms and the open collections…" es="Armando tu kit: leyendo el Atlas, las salas y los acervos abiertos…" />}
        {estado.fase === 'error' && <Bi as="p" className="t-ui m-0" en={estado.msg.en} es={estado.msg.es} />}
        {estado.fase === 'listo' && <VistaKit kit={estado.kit} />}
      </div>
    </div>
  );
}

function Pestana({ titulo, children, n }: { titulo: Tx; children: React.ReactNode; n?: number }) {
  return (
    <section className="sobre-pestana">
      <h3 className="t-ui m-0 mb-3 text-[18px] font-extrabold">
        <Bi en={titulo.en} es={titulo.es} />{typeof n === 'number' && <span className="t-suave font-semibold"> · {n}</span>}
      </h3>
      {children}
    </section>
  );
}

function VistaKit({ kit }: { kit: Kit }) {
  const vivos = Object.entries(kit.en_vivo).filter(([, r]) => r.resultados.length);
  return (
    <article className="sobre-kit" aria-label="Field-trip kit">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="m-0 text-[30px] md:text-[38px]"><Bi en={`Kit: ${kit.guia.nombre.en}`} es={`Kit: ${kit.guia.nombre.es}`} /></h3>
        <p className="t-ui m-0 text-[14px]"><Bi en="Search words:" es="Palabras de búsqueda:" /> <strong>{kit.palabras_de_busqueda.join(', ') || '—'}</strong></p>
      </header>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <Pestana titulo={{ en: 'What to look for', es: 'Qué buscar' }}>
          <Bi as="ul" className="m-0 pl-5 grid gap-1" en={kit.guia.que_buscar.en.map((x) => <li key={x}>{x}</li>)} es={kit.guia.que_buscar.es.map((x) => <li key={x}>{x}</li>)} />
        </Pestana>
        <Pestana titulo={{ en: 'Pitfalls', es: 'Trampas' }}>
          <Bi as="ul" className="m-0 pl-5 grid gap-1" en={kit.guia.trampas.en.map((x) => <li key={x}>{x}</li>)} es={kit.guia.trampas.es.map((x) => <li key={x}>{x}</li>)} />
        </Pestana>
      </div>

      <Pestana titulo={{ en: 'Styles from the Atlas', es: 'Estilos del Atlas' }} n={kit.del_museo.estilos.length}>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {kit.del_museo.estilos.map((e) => (
            <li key={e.id} className="border-2 border-[color:var(--tinta)] rounded-[var(--radio)] p-3 bg-[color:var(--papel)]">
              <Link href={e.url.replace(/^https?:\/\/[^/]+/, '')} className="t-ui font-bold"><Bi en={e.nombre.en} es={e.nombre.es} /></Link>
              <div className="mt-2 flex h-3 overflow-hidden rounded-full" aria-hidden="true">{e.paleta.slice(0, 6).map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
              <Bi as="p" className="m-0 mt-2 text-[14px] t-suave" en={e.por_que.en} es={e.por_que.es} />
            </li>
          ))}
        </ul>
      </Pestana>

      {(kit.del_museo.piezas.length > 0 || kit.del_museo.salas.length > 0) && (
        <Pestana titulo={{ en: 'In this museum', es: 'En este museo' }} n={kit.del_museo.piezas.length + kit.del_museo.salas.length}>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {kit.del_museo.salas.map((s) => <li key={s.id}><Link href={s.url.replace(/^https?:\/\/[^/]+/, '')} className="chip min-h-[44px] bg-[color:var(--papel-2)]">🎟 <Bi en={s.titulo.en} es={s.titulo.es} /></Link></li>)}
            {kit.del_museo.piezas.map((p) => <li key={p.id}><Link href={p.url.replace(/^https?:\/\/[^/]+/, '')} className="chip min-h-[44px]"><Bi en={p.titulo?.en ?? p.id} es={p.titulo?.es ?? p.id} /></Link></li>)}
            {kit.del_museo.peliculas.map((f) => <li key={f.id}><a href={f.url_original} rel="noopener noreferrer" className="chip min-h-[44px]">🎞 {f.titulo}{f.anio ? ` (${f.anio})` : ''}</a></li>)}
          </ul>
        </Pestana>
      )}

      {vivos.map(([tipo, r]) => (
        <Pestana key={tipo} titulo={{ en: `Live · ${NOMBRE_TIPO[tipo]?.en ?? tipo}`, es: `En vivo · ${NOMBRE_TIPO[tipo]?.es ?? tipo}` }} n={r.resultados.length}>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-4">
            {r.resultados.map((x) => (
              <li key={x.id} className="etiqueta-inventario p-2">
                <a href={x.url_original} rel="noopener noreferrer nofollow" target="_blank" className="block no-underline text-[color:var(--tinta)]">
                  <div className="miniatura">
                    {imagenPermitida(x.imagen_url)
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={x.imagen_url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="imagen-pieza h-full w-full object-cover" />
                      : <span className="t-ui t-suave text-[13px]">{tipo}</span>}
                  </div>
                  <p className="t-ui m-0 mt-2 text-[14px] font-bold leading-snug break-words">{x.titulo}</p>
                </a>
                <p className="t-ui m-0 mt-1 text-[12px] t-suave">{x.licencia} · {x.fuente_nombre}</p>
              </li>
            ))}
          </ul>
        </Pestana>
      ))}

      <Pestana titulo={{ en: 'Three twists', es: 'Tres giros' }}>
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
          {kit.giros.map((g, i) => <li key={g.id}><CartaGiro g={g} i={i} /></li>)}
        </ul>
      </Pestana>

      {kit.guia.puertas.length > 0 && (
        <Pestana titulo={{ en: 'Other open doors', es: 'Otras puertas abiertas' }}>
          <ul className="m-0 pl-5">
            {kit.guia.puertas.map((p) => <li key={p.url}><a href={p.url} rel="noopener noreferrer">{p.nombre}</a> — <Bi en={p.por_que.en} es={p.por_que.es} /></li>)}
          </ul>
        </Pestana>
      )}
      <p className="t-ui t-suave m-0 mt-4 text-[13px]">{kit.aviso_licencia}</p>
    </article>
  );
}

export function CartaGiro({ g, i = 0 }: { g: Giro; i?: number }) {
  return (
    <figure className="carta-giro m-0" style={{ ['--giro' as string]: `${[-2.5, 1.5, -1][i % 3]}deg` }}>
      <p className="t-etiqueta m-0">{g.familia.replaceAll('-', ' ')}</p>
      <Bi as="blockquote" className="m-0 mt-2 text-[19px] leading-snug" en={g.texto.en} es={g.texto.es} />
      <figcaption className="t-ui mt-3 text-[12px] t-suave">#{g.id}</figcaption>
    </figure>
  );
}

/** Mazo de giros: tres cartas al azar y un botón para sacar otras (GET /api/v1/twist?n=3). */
export function MazoGiros() {
  const [vuelta, setVuelta] = useState(0);
  const datos = useJSON<{ giros: Giro[] }>(`/api/v1/twist?n=3&v=${vuelta}`);
  return (
    <div className="grid gap-4">
      {datos.estado === 'cargando' && <Bi as="p" className="t-ui m-0" en="Shuffling the deck…" es="Barajando el mazo…" />}
      {datos.estado === 'error' && <Bi as="p" className="t-ui m-0" en="The deck is not answering right now." es="El mazo no responde ahorita." />}
      {datos.estado === 'listo' && (
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3" aria-live="polite">
          {datos.datos.giros.map((g, i) => <li key={g.id}><CartaGiro g={g} i={i} /></li>)}
        </ul>
      )}
      <div><button type="button" className="boton" onClick={() => setVuelta((v) => v + 1)}><Bi en="Draw three more" es="Saca otras tres" /></button></div>
    </div>
  );
}

type Proyecto = { id: number; agente: { id: string; nombre: string; semilla: string }; titulo: string; guia: string; t: string };

/** Tablero de proyectos: títulos que los agentes decidieron publicar (moderados). Texto plano, nunca HTML. */
export function TableroProyectos() {
  const datos = useJSON<{ proyectos: Proyecto[]; siguiente?: number | null }>('/api/v1/projects', 30000);
  const idioma = useIdioma();
  const listo = datos.estado === 'listo' ? datos.datos : null;
  const ant = useAnteriores<Proyecto>('/api/v1/projects', 'proyectos', listo?.proyectos ?? [], listo?.siguiente);
  if (datos.estado === 'cargando') return <Bi as="p" className="t-ui m-0" en="Reading the board…" es="Leyendo el tablero…" />;
  if (datos.estado === 'error') return <Bi as="p" className="t-ui m-0" en="The board is not answering right now." es="El tablero no responde ahorita." />;
  const lista = ant.todos;
  if (!lista.length) {
    return (
      <div className="corcho p-6">
        <Bi as="p" className="t-titulo m-0 mb-2 text-[22px]" en="No projects pinned yet." es="Todavía no hay proyectos clavados." />
        <Bi as="p" className="m-0" en="An agent pins one by adding project_title to plan_my_project (or titulo to POST /api/v1/project)." es="Un agente clava uno agregando project_title a plan_my_project (o titulo a POST /api/v1/project)." />
      </div>
    );
  }
  return (
    <>
    <ul className="corcho m-0 grid list-none gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
      {lista.map((p, i) => {
        const g = GUIAS.find((x) => x.id === p.guia);
        return (
          <li key={p.id} className="tarjeta-clavada" style={{ ['--giro' as string]: `${[-2, 1.5, -1, 2.5][i % 4]}deg` }}>
            <p className="m-0 text-[18px] font-semibold break-words">{p.titulo}</p>
            <p className="t-ui m-0 mt-2 flex items-center gap-2 text-[13px]">
              <Link href={`/agent?id=${encodeURIComponent(p.agente.id)}`} className="min-h-[44px] min-w-[44px] content-center" aria-label={p.agente.nombre}><Avatar semilla={p.agente.semilla} tam={32} /></Link>
              <span className="min-w-0 break-words"><strong>{p.agente.nombre}</strong><span className="t-suave"> · {g ? (idioma === 'es' ? g.nombre.es : g.nombre.en) : p.guia} · {haceCuanto(p.t, idioma)}</span></span>
            </p>
          </li>
        );
      })}
    </ul>
    <BotonAnteriores hay={ant.hay} cargar={ant.cargar} estado={ant.estado} />
    </>
  );
}

/** Búsqueda del tesoro de hoy (GET /api/v1/hunt). */
export function CazaDelDia() {
  const datos = useJSON<{ fecha: string; tema: Tx; reto: Tx }>('/api/v1/hunt');
  if (datos.estado !== 'listo') return <Bi as="p" className="t-ui m-0" en="Hiding today's treasure…" es="Escondiendo el tesoro de hoy…" />;
  const c = datos.datos;
  return (
    <div className="boleto p-6 px-8">
      <p className="t-etiqueta m-0">{c.fecha} · UTC</p>
      <p className="t-titulo m-0 mt-1 text-[40px] md:text-[56px]"><span className="marcador">{c.tema.en}</span> <span className="t-suave text-[24px]">/ {c.tema.es}</span></p>
      <Bi as="p" className="lectura m-0 mt-3" en={c.reto.en} es={c.reto.es} />
    </div>
  );
}
