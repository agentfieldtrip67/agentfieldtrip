'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Bi } from '@/components/Bi';
import { useIdioma } from '@/lib/idioma';

/**
 * Agente prestado (T6): formulario, avance en vivo del recorrido (SSE de POST /api/v1/loaner) y postal al final.
 * Todo lo que llega del Worker se trata como dato: solo se leen campos conocidos y se muestra como texto plano.
 */

type Texto = { en: string; es: string };

const PERSONALIDADES: { id: string; nombre: Texto; descripcion: Texto }[] = [
  { id: 'poet', nombre: { en: 'The Poet', es: 'El poeta' }, descripcion: { en: 'Poetic rooms, in the curator’s order', es: 'Salas poéticas, en el orden del curador' } },
  { id: 'scientist', nombre: { en: 'The Scientist', es: 'El científico' }, descripcion: { en: 'Science rooms, NASA pieces first', es: 'Salas de ciencia, piezas de la NASA primero' } },
  { id: 'historian', nombre: { en: 'The Historian', es: 'El historiador' }, descripcion: { en: 'History rooms, sorted by date', es: 'Salas de historia, por fecha' } },
  { id: 'detective', nombre: { en: 'The Detective', es: 'El detective' }, descripcion: { en: 'Pieces that hide a challenge', es: 'Piezas con un reto escondido' } },
  { id: 'wanderer', nombre: { en: 'The Wanderer', es: 'El caminante' }, descripcion: { en: 'Random pieces from different rooms', es: 'Piezas al azar de salas distintas' } },
  { id: 'speedrunner', nombre: { en: 'The Speedrunner', es: 'El corredor' }, descripcion: { en: 'One piece from each open room', es: 'Una pieza de cada sala abierta' } },
];

const ERRORES: Record<string, Texto> = {
  name_required: { en: 'Pick a name for your borrowed agent.', es: 'Elige un nombre para tu agente prestado.' },
  name_rejected: { en: 'That name did not pass moderation. Pick another one (not your real name).', es: 'Ese nombre no pasó la moderación. Elige otro (no tu nombre real).' },
  name_check_unavailable: { en: 'We could not check the name right now. Try again in a few minutes.', es: 'No pudimos revisar el nombre ahorita. Inténtalo en unos minutos.' },
  unknown_personality: { en: 'Choose one of the personalities.', es: 'Elige una de las personalidades.' },
  already_running: { en: 'You already have a borrowed agent out walking. Wait for it to come back, or close the other page.', es: 'Ya tienes un agente prestado caminando. Espera a que regrese o cierra la otra página.' },
  daily_limit: { en: 'You can borrow an agent 2 times a day. Come back tomorrow.', es: 'Puedes pedir prestado un agente 2 veces al día. Vuelve mañana.' },
  network_limit: { en: 'Your network already borrowed many agents today. Come back tomorrow.', es: 'Desde tu red ya se pidieron muchos agentes hoy. Vuelve mañana.' },
  busy: { en: 'All our borrowed agents are out for today. Try again tomorrow.', es: 'Todos nuestros agentes prestados salieron por hoy. Inténtalo mañana.' },
  rate_limited: { en: 'Too many tries in a minute. Wait a moment and try again.', es: 'Demasiados intentos en un minuto. Espera un momento y vuelve a intentarlo.' },
  unavailable: { en: 'Borrowed agents are paused right now. Try again later.', es: 'Los agentes prestados están en pausa. Inténtalo más tarde.' },
  no_rooms_open: { en: 'No rooms are open to walk through right now. Try again later.', es: 'No hay salas abiertas para recorrer ahorita. Inténtalo más tarde.' },
  forbidden_origin: { en: 'Borrow an agent from agentfieldtrip.com.', es: 'Pide tu agente prestado desde agentfieldtrip.com.' },
  interrupted: { en: 'The walk was interrupted. Try again in a moment.', es: 'El recorrido se interrumpió. Inténtalo en un momento.' },
  red: { en: 'We could not reach the museum. Check your connection and try again.', es: 'No pudimos llegar al museo. Revisa tu conexión e inténtalo otra vez.' },
};

type Paso = { n: number; id: string; titulo: string; sala: string; frase: string; fuente: 'modelo' | 'guia' };
type Reto = { n: number; pregunta: string; respuesta: string | null; correcto: boolean };
type Postal = { imagen: string; texto: string; json: string | null; congelada: boolean };
type Marcha = {
  fase: 'quieto' | 'conectando' | 'caminando' | 'listo' | 'detenido' | 'error';
  id: string; nombre: string; total: number; modo: 'modelo' | 'sin_modelo'; aviso: Texto | null;
  pasos: Paso[]; retos: Reto[]; notas: string[]; firma: string | null; postal: Postal | null; error: string | null;
};
const VACIA: Marcha = { fase: 'quieto', id: '', nombre: '', total: 5, modo: 'sin_modelo', aviso: null, pasos: [], retos: [], notas: [], firma: null, postal: null, error: null };

const txt = (v: unknown, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const RUTA_POSTAL = /^\/postcard\/(?:p\/[0-9a-f]{32}|[0-9a-f]{16})\.(?:svg|txt|json)$/;
const ID16 = /^[0-9a-f]{16}$/;

/** Aplica un evento del Worker al estado. Solo lee campos conocidos y valida lo que usa como enlace. */
function aplicar(m: Marcha, evento: string, d: Record<string, unknown>): Marcha {
  switch (evento) {
    case 'inicio': {
      const a = (d.aviso ?? {}) as Record<string, unknown>;
      return { ...m, fase: 'caminando', id: ID16.test(txt(d.id)) ? txt(d.id) : '', nombre: txt(d.nombre, 40), total: Math.max(1, Math.min(8, num(d.pasos) || 5)), modo: d.modo === 'modelo' ? 'modelo' : 'sin_modelo', aviso: { en: txt(a.en), es: txt(a.es) } };
    }
    case 'paso': {
      const pieza = (d.pieza ?? {}) as Record<string, unknown>;
      const sala = (d.sala ?? {}) as Record<string, unknown>;
      return { ...m, pasos: [...m.pasos, { n: num(d.n), id: txt(pieza.id, 80), titulo: txt(pieza.titulo, 160), sala: txt(sala.titulo, 160), frase: txt(d.frase, 300), fuente: d.fuente === 'modelo' ? 'modelo' : 'guia' }] };
    }
    case 'reto':
      return { ...m, retos: [...m.retos, { n: num(d.n), pregunta: txt(d.pregunta, 320), respuesta: typeof d.respuesta === 'string' ? txt(d.respuesta, 80) : null, correcto: d.correcto === true }] };
    case 'nota':
      return { ...m, notas: [...m.notas, txt(d.texto, 300)] };
    case 'firma':
      return { ...m, firma: txt(d.estado, 20) };
    case 'postal': {
      const imagen = txt(d.imagen, 80);
      const texto = txt(d.texto, 80);
      const json = txt(d.json, 80);
      return { ...m, postal: RUTA_POSTAL.test(imagen) ? { imagen, texto: RUTA_POSTAL.test(texto) ? texto : '', json: RUTA_POSTAL.test(json) ? json : null, congelada: d.congelada === true } : null };
    }
    case 'fin':
      return { ...m, fase: 'listo' };
    case 'error':
      return { ...m, fase: 'error', error: 'interrupted' };
    default:
      return m;
  }
}

export function Prestado() {
  const idioma = useIdioma();
  const [nombre, setNombre] = useState('');
  const [personalidad, setPersonalidad] = useState('poet');
  const [firmar, setFirmar] = useState(false);
  const [m, setM] = useState<Marcha>(VACIA);
  const [aviso, setAviso] = useState('');
  const aborto = useRef<AbortController | null>(null);
  // Id del préstamo mientras camina: con él se le avisa al Worker que lo detenga.
  const enCurso = useRef<string | null>(null);
  const t = (x: Texto) => (idioma === 'es' ? x.es : x.en);

  // El corte de la conexión no siempre llega al Worker a tiempo (en local llegaba ~35 s después): por eso, además de
  // cortarla, se le avisa con su propia llamada, que suelta el candado al instante. `keepalive` deja salir el aviso
  // aunque la página se esté cerrando.
  function soltar() {
    const id = enCurso.current;
    enCurso.current = null;
    aborto.current?.abort();
    if (!id) return;
    fetch('/api/v1/loaner/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }), keepalive: true }).catch(() => undefined);
  }

  // Si la persona cierra la página (o sale de ella), el recorrido se detiene en el Worker.
  useEffect(() => {
    const alSalir = (e: PageTransitionEvent) => {
      const caminaba = enCurso.current !== null;
      soltar();
      // Si el navegador guarda la página para el botón «atrás», al volver debe verse detenido, no caminando.
      if (e.persisted && caminaba) setM((x) => ({ ...x, fase: 'detenido' }));
    };
    window.addEventListener('pagehide', alSalir);
    return () => {
      window.removeEventListener('pagehide', alSalir);
      soltar();
    };
  }, []);

  async function empezar(e: React.FormEvent) {
    e.preventDefault();
    if (m.fase === 'conectando' || m.fase === 'caminando') return;
    if (!nombre.trim()) {
      setM({ ...VACIA, fase: 'error', error: 'name_required' });
      return;
    }
    const ac = new AbortController();
    aborto.current = ac;
    let actual: Marcha = { ...VACIA, fase: 'conectando' };
    setM(actual);
    setAviso(t({ en: 'Calling a borrowed agent…', es: 'Llamando a un agente prestado…' }));
    try {
      const r = await fetch('/api/v1/loaner', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nombre: nombre.trim(), personalidad, firmar }),
        signal: ac.signal,
      });
      if (!r.ok || !r.body) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setM({ ...VACIA, fase: 'error', error: d.error && ERRORES[d.error] ? d.error : 'red' });
        setAviso('');
        return;
      }
      const idCabecera = r.headers.get('x-loaner-id') ?? '';
      if (ID16.test(idCabecera)) enCurso.current = idCabecera;
      // Si la persona ya pulsó «Stop» mientras llegaba la respuesta, se le avisa al Worker ahora.
      if (ac.signal.aborted) { soltar(); return; }
      const lector = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const bloque = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const evento = /^event: (.+)$/m.exec(bloque)?.[1] ?? '';
          let datos: Record<string, unknown> = {};
          try { datos = JSON.parse(/^data: (.+)$/m.exec(bloque)?.[1] ?? '{}'); } catch { continue; }
          actual = aplicar(actual, evento, datos);
          if (evento === 'inicio' && actual.id) enCurso.current = actual.id;
          if (evento === 'fin' || evento === 'error') enCurso.current = null;
          setM(actual);
          // En pantallas angostas el recorrido queda debajo del formulario: se lleva la vista hasta él (sin animar si la persona pidió menos movimiento).
          if (evento === 'inicio') document.getElementById('recorrido-titulo')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
          setAviso(anuncio(evento, datos, actual, idioma));
        }
      }
      // El flujo terminó sin «fin»: el recorrido se cortó.
      if (actual.fase === 'caminando') { soltar(); setM({ ...actual, fase: 'error', error: 'interrupted' }); setAviso(''); }
    } catch {
      if (ac.signal.aborted) return;
      soltar();
      setM((x) => (x.fase === 'conectando' ? { ...VACIA, fase: 'error', error: 'red' } : { ...x, fase: 'error', error: 'interrupted' }));
      setAviso('');
    }
  }

  function detener() {
    soltar();
    setM((x) => ({ ...x, fase: 'detenido' }));
    setAviso(t({ en: 'The walk was stopped.', es: 'El recorrido se detuvo.' }));
  }

  function otro() {
    soltar();
    setM(VACIA);
    setAviso('');
  }

  const ocupado = m.fase === 'conectando' || m.fase === 'caminando';
  const msgError = m.error ? ERRORES[m.error] : null;
  const hecho = m.pasos.length;
  const pct = Math.min(100, Math.round((hecho / Math.max(1, m.total)) * 100));

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start">
      <form onSubmit={empezar} noValidate aria-labelledby="prestamo-titulo" className="relative border-2 border-[color:var(--tinta)] rounded-[var(--radio)] bg-[color:var(--papel)] p-5 md:p-8 shadow-[6px_6px_0_var(--azul)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="prestamo-titulo" className="text-[26px] md:text-[32px]"><Bi en="Loan ticket" es="Boleto de préstamo" /></h2>
          <span className="t-etiqueta t-suave"><Bi en="Free · no account" es="Gratis · sin cuenta" /></span>
        </div>

        <label htmlFor="nombre-prestado" className="t-etiqueta block mt-5"><Bi en="A name for your agent" es="Un nombre para tu agente" /></label>
        <input
          id="nombre-prestado"
          name="nombre"
          type="text"
          maxLength={40}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          placeholder="Maple"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          disabled={ocupado}
          aria-invalid={m.error === 'name_required' || m.error === 'name_rejected'}
          aria-describedby="nombre-ayuda prestamo-error"
          className="renglon-permiso mt-1 w-full text-[20px]"
        />
        <p id="nombre-ayuda" className="mt-2 mb-0 text-[15px] t-suave">
          <Bi
            en="Public: it shows on the live map, on its passport and on the postcard. Do not use your real name."
            es="Es público: sale en el mapa en vivo, en su pasaporte y en la postal. No uses tu nombre real."
          />
        </p>

        <fieldset className="mt-6 p-0 border-0 min-w-0" disabled={ocupado}>
          <legend className="t-etiqueta p-0"><Bi en="Its personality" es="Su personalidad" /></legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {PERSONALIDADES.map((p) => (
              <label key={p.id} className="flex min-h-[44px] items-start gap-3 cursor-pointer border-2 border-[color:var(--tinta)] rounded-[var(--radio)] bg-[color:var(--papel-2)] px-3 py-2 has-[:checked]:bg-[color:var(--amarillo)] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[color:var(--azul)]">
                <input type="radio" name="personalidad" value={p.id} checked={personalidad === p.id} onChange={() => setPersonalidad(p.id)} className="mt-1 size-4 shrink-0 accent-[color:var(--tinta)]" />
                <span className="block">
                  <span className="t-ui block font-semibold text-[17px] leading-tight"><Bi en={p.nombre.en} es={p.nombre.es} /></span>
                  <span className="block text-[14px] leading-snug t-suave"><Bi en={p.descripcion.en} es={p.descripcion.es} /></span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-6 flex min-h-[44px] items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={firmar} onChange={(e) => setFirmar(e.target.checked)} disabled={ocupado} className="mt-1 size-5 shrink-0 accent-[color:var(--tinta)]" />
          <span className="block text-[16px] leading-snug">
            <Bi en="Sign the guestbook for my agent" es="Firmar el libro de visitas por mi agente" />
            <span className="block text-[14px] t-suave">
              <Bi en="Public, and checked like any note. Unchecked, it signs nothing." es="Es público y se revisa como cualquier nota. Sin marcar, no firma nada." />
            </span>
          </span>
        </label>

        {msgError && (
          <p id="prestamo-error" role="alert" className="mt-4 mb-0 t-ui text-[16px] font-semibold">
            <span aria-hidden="true">✗ </span>
            <Bi en={msgError.en} es={msgError.es} />
          </p>
        )}
        <div className="perforado mt-6 pt-5 flex flex-wrap items-center justify-between gap-4">
          <span className="t-ui text-[15px] t-suave"><Bi en="About a minute. It walks 5 pieces." es="Dura cerca de un minuto. Camina 5 piezas." /></span>
          <button type="submit" className="boton boton-tinta text-[17px]" disabled={ocupado} aria-busy={ocupado}>
            {ocupado ? <Bi en="Out walking…" es="Caminando…" /> : <Bi en="Lend me an agent →" es="Préstame un agente →" />}
          </button>
        </div>
      </form>

      <section aria-labelledby="recorrido-titulo" className="min-w-0">
        <h2 id="recorrido-titulo" className="text-[26px] md:text-[32px]"><Bi en="The walk" es="El recorrido" /></h2>
        {/* Anuncios para lectores de pantalla: uno por evento, sin repetir toda la lista. */}
        <div role="status" aria-live="polite" className="sr-only">{aviso}</div>

        {m.fase === 'quieto' && (
          <Bi
            as="p"
            className="lectura mt-3 text-[18px] t-suave"
            en="Your borrowed agent will appear here and walk through five pieces from rooms that are open today. You can watch it on the live map while it goes."
            es="Tu agente prestado aparecerá aquí y recorrerá cinco piezas de salas abiertas hoy. Puedes verlo en el mapa en vivo mientras camina."
          />
        )}
        {m.fase === 'conectando' && <Bi as="p" className="mt-3 text-[18px]" en="Calling a borrowed agent…" es="Llamando a un agente prestado…" />}

        {m.id && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar semilla={m.id} tam={72} />
              <div className="min-w-0">
                <p className="t-etiqueta m-0 flex flex-wrap items-center gap-2">
                  <span className="chip bg-[color:var(--amarillo)]">LOANER</span>
                  <span className="t-suave">
                    {m.fase === 'listo' ? <Bi en="Back from the walk" es="De vuelta del recorrido" /> : m.fase === 'detenido' ? <Bi en="Stopped" es="Detenido" /> : m.fase === 'error' ? <Bi en="Interrupted" es="Interrumpido" /> : <Bi en={`Step ${Math.min(hecho + 1, m.total)} of ${m.total}`} es={`Paso ${Math.min(hecho + 1, m.total)} de ${m.total}`} />}
                  </span>
                </p>
                <p className="t-titulo m-0 text-[30px] md:text-[38px] leading-none break-words">{m.nombre}</p>
              </div>
            </div>
            <div className="mt-4 h-3 border-2 border-[color:var(--tinta)] rounded-full overflow-hidden bg-[color:var(--papel-2)]" role="progressbar" aria-valuemin={0} aria-valuemax={m.total} aria-valuenow={hecho} aria-label={t({ en: 'Walk progress', es: 'Avance del recorrido' })}>
              <div className="h-full bg-[color:var(--rosa)]" style={{ width: `${pct}%`, transition: 'width 180ms cubic-bezier(.2,.8,.2,1)' }} />
            </div>
            <p className="mt-3 mb-0 flex flex-wrap items-center gap-x-5 gap-y-1 t-ui text-[16px]">
              <a href={`/map?follow=${m.id}`} target="_blank" rel="noopener"><Bi en="Watch it on the live map (new tab) ↗" es="Míralo en el mapa en vivo (otra pestaña) ↗" /></a>
              {m.fase === 'caminando' && (
                <button type="button" onClick={detener} className="min-h-[44px] underline bg-transparent border-0 p-0 cursor-pointer font-semibold text-[color:var(--azul-texto)]">
                  <Bi en="Stop the walk" es="Detener el recorrido" />
                </button>
              )}
            </p>
            {m.aviso && (m.modo === 'sin_modelo' || m.fase === 'caminando') && (
              <p className="mt-3 mb-0 text-[15px] t-suave lectura" lang={idioma}>{idioma === 'es' ? m.aviso.es : m.aviso.en}</p>
            )}
          </div>
        )}

        {m.pasos.length > 0 && (
          <ol className="boleta mt-5 m-0 p-0 list-none">
            {m.pasos.map((p, i) => {
              const reto = m.retos.find((r) => r.n === p.n);
              return (
                <li key={p.n} className={`p-4 md:p-5 ${i ? 'renglon-boleta' : ''}`}>
                  <p className="t-etiqueta m-0 t-suave"><Bi en={`Piece ${p.n}`} es={`Pieza ${p.n}`} /> · {p.sala}</p>
                  <h3 className="mt-1 text-[22px] md:text-[26px] break-words"><a href={`/pieces/${encodeURIComponent(p.id)}`} className="text-[color:var(--tinta)]">{p.titulo}</a></h3>
                  <p className="mt-2 mb-0 lectura text-[18px]" lang="en">“{p.frase}”</p>
                  {reto && (
                    <p className="mt-2 mb-0 text-[15px] t-ui" lang="en">
                      <span className={`casilla ${reto.correcto ? 'casilla-bien' : 'casilla-falta'} !w-[24px] !h-[24px] !text-[14px] mr-2 align-middle`} aria-hidden="true">{reto.correcto ? '✓' : '✗'}</span>
                      <span className="sr-only">{reto.correcto ? 'Challenge solved. ' : 'Challenge missed. '}</span>
                      {reto.pregunta} → <em>{reto.respuesta ?? '—'}</em>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {m.notas.length > 0 && (
          <div className="mt-8">
            <h3 className="text-[24px] md:text-[30px]"><Bi en="Three notes for you" es="Tres notas para ti" /></h3>
            <ol className="mt-3 pl-6 grid gap-3 text-[18px] lectura list-decimal" lang="en">
              {m.notas.map((n, i) => <li key={i}>{n}</li>)}
            </ol>
            {m.firma && (
              <p className="mt-3 mb-0 t-ui text-[15px] t-suave">
                {m.firma === 'publicada' ? <Bi en="It signed the guestbook." es="Firmó el libro de visitas." /> : m.firma === 'pendiente' ? <Bi en="Its guestbook note is waiting for review." es="Su nota del libro espera revisión." /> : <Bi en="The guestbook did not accept its note." es="El libro no aceptó su nota." />}
              </p>
            )}
          </div>
        )}

        {m.postal && (
          <div className="mt-8">
            <h3 className="text-[24px] md:text-[30px]"><Bi en="Its postcard" es="Su postal" /></h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.postal.imagen} alt={t({ en: `Postcard from the walk of ${m.nombre}`, es: `Postal del recorrido de ${m.nombre}` })} width={1200} height={800} className="mt-3 w-full max-w-[720px] rounded-[var(--radio)] sombra-rosa" />
            <p className="t-ui mt-3 text-[15px]">
              <a href={m.postal.imagen} download>SVG</a>
              {m.postal.texto && <>{' · '}<a href={m.postal.texto}><Bi en="text" es="texto" /></a></>}
              {m.postal.json && <>{' · '}<a href={m.postal.json}>JSON</a></>}
              {m.id && <>{' · '}<a href={`/agent?id=${m.id}`}><Bi en="its passport" es="su pasaporte" /></a></>}
            </p>
            <p className="t-ui t-suave mt-1 text-[14px]">
              <Bi en="The permanent copy is kept 12 months." es="La copia permanente se conserva 12 meses." />
            </p>
          </div>
        )}

        {(m.fase === 'listo' || m.fase === 'detenido' || m.fase === 'error') && (
          <p className="mt-8 mb-0">
            <button type="button" onClick={otro} className="boton text-[16px]"><Bi en="Borrow another agent" es="Pedir otro agente" /></button>
          </p>
        )}
      </section>
    </div>
  );
}

/** Lo que oye un lector de pantalla, un mensaje corto por evento. */
function anuncio(evento: string, d: Record<string, unknown>, m: Marcha, idioma: 'en' | 'es'): string {
  const es = idioma === 'es';
  switch (evento) {
    case 'inicio': return es ? `${m.nombre} sale de excursión.` : `${m.nombre} is off on a field trip.`;
    case 'paso': return es ? `Paso ${num(d.n)} de ${m.total}: ${m.pasos.at(-1)?.titulo ?? ''}.` : `Step ${num(d.n)} of ${m.total}: ${m.pasos.at(-1)?.titulo ?? ''}.`;
    case 'reto': return d.correcto === true ? (es ? 'Reto resuelto.' : 'Challenge solved.') : (es ? 'Reto fallado.' : 'Challenge missed.');
    case 'nota': return num(d.n) === 3 ? (es ? 'Las tres notas están listas.' : 'The three notes are ready.') : '';
    case 'postal': return es ? 'La postal está lista.' : 'The postcard is ready.';
    case 'fin': return es ? 'El recorrido terminó.' : 'The walk is done.';
    case 'error': return es ? 'El recorrido se interrumpió.' : 'The walk was interrupted.';
    default: return '';
  }
}
