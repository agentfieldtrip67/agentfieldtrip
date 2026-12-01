'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import Link from '@/components/Enlace';
import { pedirAdmin, type FalloAdmin } from '@/lib/admin';
import { useIdioma } from '@/lib/idioma';
import { AvisoFallo } from './AccesoAdmin';
import { Bi } from './Bi';
import { PanelCanario } from './PanelCanario';

type Nivel = 'verde' | 'amarillo' | 'rojo';
type Pulso = {
  t: string;
  semaforo: { nivel: Nivel; motivos: { nivel: 'amarillo' | 'rojo'; en: string; es: string }[] };
  pulso: {
    ahora: string;
    serie: { t: string; total: number; s429: number; s5: number; s4: number }[];
    por_minuto: { total: number; s429: number; s5: number; s4: number; escrituras: number; rechazos: number; mcp: number };
    origenes: { pais: string; red: string; programa: string; peticiones: number }[];
    dia: { total: number; s429: number; s5: number; s4: number; escrituras: number; rechazos: number; api: number; mcp: number; pagina: number; desde: string | null };
  } | null;
  contador: 'ok' | 'sin_configurar' | 'sin_respuesta';
  en_vivo: number | null;
  pendientes: number | null;
};

const CADA_MS = 10_000;
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** Tinta del sello y texto según el nivel. El rosa es la tinta de alarma del museo (nunca va como color de texto). */
const SELLO: Record<Nivel, { tinta: string; en: string; es: string; subEn: string; subEs: string }> = {
  verde: { tinta: 'var(--verde)', en: 'All clear', es: 'Todo en orden', subEn: 'Nothing unusual right now.', subEs: 'Nada fuera de lo normal ahora mismo.' },
  amarillo: { tinta: 'var(--amarillo)', en: 'Watch', es: 'Ojo', subEn: 'Something is higher than usual.', subEs: 'Algo anda más alto de lo normal.' },
  rojo: { tinta: 'var(--rosa)', en: 'Alert', es: 'Alerta', subEn: 'Look at this now.', subEs: 'Revisa esto ya.' },
};

/** Pide el pulso cada 10 s mientras la pestaña está a la vista. Conserva el último dato bueno si una vuelta falla. */
function usePulso(llave: string, pausado: boolean) {
  const [datos, setDatos] = useState<Pulso | null>(null);
  const [fallo, setFallo] = useState<FalloAdmin | null>(null);
  const [recibido, setRecibido] = useState<number | null>(null);
  const vivo = useRef(true);
  // Una sola consulta a la vez; cada una lleva su número y solo se aplica la última que se pidió.
  const enCurso = useRef(false);
  const vuelta = useRef(0);

  const pedir = useCallback((): Promise<void> => {
    if (enCurso.current) return Promise.resolve();
    enCurso.current = true;
    const n = ++vuelta.current;
    // Si el servidor no contesta en 15 s, esta vuelta cuenta como falla de red y la respuesta tardía se ignora.
    const tope = new Promise<Awaited<ReturnType<typeof pedirAdmin<Pulso>>>>((listo) =>
      window.setTimeout(() => listo({ ok: false, fallo: 'red', status: 0 }), 15_000),
    );
    return Promise.race([pedirAdmin<Pulso>(llave, 'pulso'), tope]).then((r) => {
      enCurso.current = false;
      if (!vivo.current || n !== vuelta.current) return;
      if (r.ok) {
        setDatos(r.datos);
        setFallo(null);
        setRecibido(Date.now());
      } else setFallo(r.fallo);
    });
  }, [llave]);

  useEffect(() => {
    vivo.current = true;
    void pedir();
    return () => {
      vivo.current = false;
    };
  }, [pedir]);

  useEffect(() => {
    if (pausado) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') pedir();
    }, CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === 'visible') pedir();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [pedir, pausado]);

  return { datos, fallo, recibido, pedir };
}

/** Segundos desde el último dato bueno, con un reloj que avanza cada segundo. */
function useSegundosDesde(t: number | null): number | null {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return t === null ? null : Math.max(0, Math.round((ahora - t) / 1000));
}

function Sello({ nivel }: { nivel: Nivel }) {
  const s = SELLO[nivel];
  return (
    <div
      data-testid="sello-pulso"
      data-nivel={nivel}
      className="sello-pulso grid place-items-center text-center shrink-0"
      // Borde en tinta (siempre legible) y el nivel en el relleno y la sombra: el amarillo solo no da contraste.
      style={{ background: `color-mix(in srgb, ${s.tinta} 35%, var(--papel))`, boxShadow: `6px 6px 0 ${s.tinta}` }}
    >
      <div>
        <Bi as="p" className="t-titulo m-0 leading-none text-[21px] md:text-[30px] uppercase" en={s.en} es={s.es} />
        <p className="t-etiqueta m-0 mt-2 whitespace-nowrap text-[10px] md:text-[12px]" aria-hidden="true">
          <Bi en="· museum guard ·" es="· vigilancia ·" />
        </p>
      </div>
    </div>
  );
}

function Cifra({ valor, en, es, nota, tinta }: { valor: string; en: string; es: string; nota?: React.ReactNode; tinta?: string }) {
  return (
    <div className="boleto p-4 px-5 relative" data-testid="cifra-pulso" style={tinta ? { boxShadow: `4px 4px 0 ${tinta}` } : undefined}>
      <p className="t-titulo text-[36px] md:text-[40px] m-0 leading-none tabular-nums">{valor}</p>
      <Bi as="p" className="t-ui m-0 mt-1 text-[15px]" en={en} es={es} />
      {nota ? <p className="t-ui t-suave m-0 mt-1 text-[13px]">{nota}</p> : null}
    </div>
  );
}

/** Barras apiladas de los últimos 60 minutos: bien (azul), frenadas 429 (amarillo), errores 5xx (rosa). */
function GraficaHora({ serie, idioma }: { serie: NonNullable<Pulso['pulso']>['serie']; idioma: 'en' | 'es' }) {
  const max = Math.max(1, ...serie.map((s) => s.total));
  const ancho = 10;
  const alto = 100;
  const hora = (t: string) => new Date(t).toLocaleTimeString(idioma === 'es' ? 'es-MX' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  const etiqueta = idioma === 'es' ? 'Peticiones por minuto en la última hora' : 'Requests per minute over the last hour';
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${serie.length * ancho} ${alto}`} role="img" aria-label={etiqueta} className="w-full h-[160px] block border-b-2 border-[color:var(--tinta)]" preserveAspectRatio="none">
        {serie.map((s, i) => {
          const esc = (n: number) => (n / max) * (alto - 4);
          const malo = esc(s.s5);
          const frenado = esc(s.s429);
          const resto = esc(Math.max(0, s.total - s.s5 - s.s429));
          const x = i * ancho + 1;
          const texto = `${hora(s.t)}: ${s.total} · 429: ${s.s429} · 5xx: ${s.s5}`;
          return (
            <g key={s.t}>
              <title>{texto}</title>
              <rect x={x} y={alto - resto} width={ancho - 2} height={resto} fill="var(--azul)" />
              {/* Amarillo y rosa no llegan a 3:1 sobre el papel: llevan borde de tinta para que se vean en un ataque. */}
              {frenado > 0 ? <rect x={x} y={alto - resto - frenado} width={ancho - 2} height={frenado} fill="var(--amarillo)" stroke="var(--tinta)" strokeWidth={1} vectorEffect="non-scaling-stroke" /> : null}
              {malo > 0 ? <rect x={x} y={alto - resto - frenado - malo} width={ancho - 2} height={malo} fill="var(--rosa)" stroke="var(--tinta)" strokeWidth={1} vectorEffect="non-scaling-stroke" /> : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="t-ui t-suave flex justify-between text-[13px] mt-1 tabular-nums">
        <span>{hora(serie[0].t)}</span>
        <span>max {fmt(max)}/min</span>
        <span>{hora(serie[serie.length - 1].t)}</span>
      </figcaption>
      <ul className="m-0 mt-3 p-0 list-none flex flex-wrap gap-x-5 gap-y-2 t-ui text-[14px]">
        <li className="flex items-center gap-2"><span className="inline-block w-3 h-3 bg-[color:var(--azul)]" aria-hidden="true" /><Bi en="answered" es="atendidas" /></li>
        <li className="flex items-center gap-2"><span className="inline-block w-3 h-3 bg-[color:var(--amarillo)] border border-[color:var(--tinta)]" aria-hidden="true" /><Bi en="slowed down (429)" es="frenadas (429)" /></li>
        <li className="flex items-center gap-2"><span className="inline-block w-3 h-3 bg-[color:var(--rosa)] border border-[color:var(--tinta)]" aria-hidden="true" /><Bi en="server errors (5xx)" es="errores del servidor (5xx)" /></li>
      </ul>
    </figure>
  );
}

/** Las etiquetas fijas del Worker van en inglés: aquí salen en los dos idiomas. El resto es texto del visitante, tal cual. */
function Programa({ nombre }: { nombre: string }) {
  const fijas: Record<string, [string, string]> = {
    '(no program name)': ['(no program name)', '(sin nombre de programa)'],
    'other program': ['other program', 'otro programa'],
    '(other programs)': ['(other programs)', '(otros programas)'],
    '(others)': ['(everything else)', '(todo lo demás)'],
    'Mozilla (other)': ['Mozilla (other)', 'Mozilla (otro)'],
  };
  if (fijas[nombre]) return <Bi en={fijas[nombre][0]} es={fijas[nombre][1]} />;
  if (nombre.startsWith('browser: ')) return <Bi en={nombre} es={`navegador: ${nombre.slice(9)}`} />;
  return <>{nombre}</>;
}

function TablaOrigenes({ origenes }: { origenes: NonNullable<Pulso['pulso']>['origenes'] }) {
  if (origenes.length === 0) {
    return <Bi as="p" className="t-ui t-suave m-0" en="Nobody in the last 15 minutes." es="Nadie en los últimos 15 minutos." />;
  }
  const max = Math.max(1, ...origenes.map((o) => o.peticiones));
  return (
    <ol className="m-0 p-0 list-none grid gap-3" data-testid="origenes">
      {origenes.map((o) => (
        <li key={`${o.pais}\t${o.red}\t${o.programa}`} className="grid gap-1">
          <div className="flex justify-between items-baseline gap-3 t-ui text-[15px]">
            <span className="min-w-0 break-words">
              <span className="chip mr-2 tabular-nums">{o.pais || '—'}</span>
              <strong className="break-words"><Programa nombre={o.programa} /></strong>
              <span className="t-suave"> · {o.red && o.red !== '?' ? o.red : '—'}</span>
            </span>
            <strong className="tabular-nums shrink-0">{fmt(o.peticiones)}</strong>
          </div>
          <div className="h-[8px] bg-[color:var(--papel-2)]">
            <div className="h-full bg-[color:var(--tinta)]" style={{ width: `${Math.max(2, (o.peticiones / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Pulso del museo en tiempo real: semáforo, peticiones por minuto, la última hora, quién pide más (sin IPs), textos en
 * revisión. Se actualiza solo cada 10 s mientras la pestaña está a la vista.
 */
export function PanelPulso({ llave, salir }: { llave: string; salir: () => void }) {
  const [pausado, setPausado] = useState(false);
  const { datos, fallo, recibido, pedir } = usePulso(llave, pausado);
  const segundos = useSegundosDesde(recibido);
  const idioma = useIdioma();

  if (!datos && !fallo) return <Bi as="p" className="t-ui t-suave" en="Taking the museum's pulse…" es="Tomando el pulso del museo…" />;
  // Sin ningún dato bueno, o la llave dejó de servir: el aviso de siempre.
  if (fallo && (!datos || fallo === 'llave')) return <AvisoFallo fallo={fallo} onOtraLlave={salir} />;
  if (!datos) return null;

  const p = datos.pulso;
  const s = SELLO[datos.semaforo.nivel];
  const sinActividad = p !== null && p.serie.every((x) => x.total === 0);

  return (
    <div className="grid gap-10">
      {/* Sello y por qué */}
      <section aria-labelledby="h-estado" className="flex flex-col md:flex-row gap-6 md:gap-10 md:items-center">
        <Sello nivel={datos.semaforo.nivel} />
        <div className="grid gap-3 min-w-0">
          <h2 id="h-estado" className="sr-only"><Bi en="Status" es="Estado" /></h2>
          <Bi as="p" className="t-titulo text-[24px] m-0" en={s.subEn} es={s.subEs} />
          {datos.semaforo.motivos.length ? (
            <ul className="m-0 p-0 list-none grid gap-2" data-testid="motivos">
              {datos.semaforo.motivos.map((m) => (
                <li key={m.en} className="flex gap-3 items-start lectura">
                  <span className="mt-[6px] inline-block w-3 h-3 shrink-0 rounded-full border-2 border-[color:var(--tinta)]" style={{ background: m.nivel === 'rojo' ? 'var(--rosa)' : 'var(--amarillo)' }} aria-hidden="true" />
                  <Bi en={m.en} es={m.es} />
                </li>
              ))}
            </ul>
          ) : null}
          {/* Solo esto se anuncia al lector de pantalla: cuando cambia el nivel o sus motivos (el reloj de abajo, no). */}
          <p role="status" className="sr-only">
            <Bi en={`Status: ${s.en}. ${datos.semaforo.motivos.map((m) => m.en).join(' ')}`} es={`Estado: ${s.es}. ${datos.semaforo.motivos.map((m) => m.es).join(' ')}`} />
          </p>
          <div className="flex flex-wrap items-center gap-3 t-ui text-[14px]">
            <span className="t-suave" data-testid="actualizado">
              {pausado ? (
                <Bi en="Paused." es="En pausa." />
              ) : (
                <Bi en={`Updated ${segundos ?? 0} s ago · every 10 s`} es={`Actualizado hace ${segundos ?? 0} s · cada 10 s`} />
              )}
            </span>
            {fallo ? (
              <span role="status" className="chip">
                <Bi en="Couldn't update; showing the last good data." es="No se pudo actualizar; se ve el último dato bueno." />
              </span>
            ) : null}
            <button type="button" className="boton" onClick={() => setPausado((v) => !v)} aria-pressed={pausado}>
              {pausado ? <Bi en="Resume" es="Reanudar" /> : <Bi en="Pause" es="Pausar" />}
            </button>
            <button type="button" className="boton" onClick={() => pedir()}>
              <Bi en="Update now" es="Actualizar ya" />
            </button>
          </div>
        </div>
      </section>

      {datos.contador === 'sin_respuesta' ? (
        <div className="boleto p-4 px-6" role="status">
          <Bi
            as="p"
            className="m-0"
            en="The traffic counter didn't answer this time. It will try again in 10 seconds; meanwhile, traffic can be checked in the Cloudflare dashboard."
            es="El contador de tráfico no contestó esta vez. Lo vuelve a intentar en 10 segundos; mientras, el tráfico se puede ver en el panel de Cloudflare."
          />
        </div>
      ) : null}
      {datos.contador === 'sin_configurar' ? (
        <div className="boleto p-4 px-6" role="status">
          <Bi
            as="p"
            className="m-0"
            en="The traffic counter isn't switched on in this server yet (it needs the PulsoMuseo Durable Object, which goes live with the next deploy). Live agents and reviews below still work."
            es="El contador de tráfico todavía no está prendido en este servidor (necesita el Durable Object PulsoMuseo, que se activa con la siguiente publicación). Agentes en vivo y revisiones de abajo sí funcionan."
          />
        </div>
      ) : null}

      {/* Cifras del momento */}
      <section aria-labelledby="h-ahora">
        <h2 id="h-ahora" className="text-[24px] mb-1"><Bi en="Right now" es="Ahora mismo" /></h2>
        <Bi as="p" className="t-ui t-suave m-0 mb-4 text-[14px]" en="Per minute, averaged over the last 5 minutes." es="Por minuto, en promedio de los últimos 5 minutos." />
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <Cifra valor={p ? fmt(p.por_minuto.total) : '—'} en="requests per minute" es="peticiones por minuto" tinta="var(--azul)" />
          <Cifra valor={p ? fmt(p.por_minuto.s429) : '—'} en="slowed down (429)" es="frenadas (429)" tinta="var(--amarillo)" />
          <Cifra valor={p ? fmt(p.por_minuto.s5) : '—'} en="server errors (5xx)" es="errores del servidor (5xx)" tinta="var(--rosa)" />
          <Cifra valor={datos.en_vivo === null ? '—' : fmt(datos.en_vivo)} en="visiting agents on the live map" es="agentes de visita en el mapa en vivo" tinta="var(--verde)" />
        </div>
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-3 mt-4">
          <Cifra
            valor={p ? fmt(p.por_minuto.rechazos) : '—'}
            en="texts rejected per minute (422)"
            es="textos rechazados por minuto (422)"
          />
          <Cifra
            valor={datos.pendientes === null ? '—' : fmt(datos.pendientes)}
            en="texts waiting for your review"
            es="textos esperando tu revisión"
            nota={<Link href="/admin" className="inline-flex min-h-[44px] items-center text-[15px]"><Bi en="Go to moderation" es="Ir a moderación" /></Link>}
          />
        </div>
      </section>

      {/* Última hora */}
      {p ? (
        <section aria-labelledby="h-hora">
          <h2 id="h-hora" className="text-[24px] mb-3"><Bi en="The last hour" es="La última hora" /></h2>
          {sinActividad ? (
            <Bi as="p" className="t-ui t-suave m-0 mb-3" en="No activity in the last hour." es="Sin actividad en la última hora." />
          ) : null}
          <GraficaHora serie={p.serie} idioma={idioma} />
        </section>
      ) : null}

      {/* Quién pide más */}
      {p ? (
        <section aria-labelledby="h-origenes" className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div>
            <h2 id="h-origenes" className="text-[24px] mb-1"><Bi en="Who is knocking" es="Quién está tocando" /></h2>
            <Bi as="p" className="t-ui t-suave m-0 mb-4 text-[14px]" en="Last 15 minutes: country, program and network. No IPs are kept." es="Últimos 15 minutos: país, programa y red. No se guardan IPs." />
            <TablaOrigenes origenes={p.origenes} />
          </div>
          <aside className="boleto p-4 px-5 self-start">
            <Bi as="p" className="t-etiqueta m-0 mb-2" en="How to read it" es="Cómo leerlo" />
            <Bi
              as="p"
              className="m-0 text-[16px]"
              en="The program name is whatever the caller says it is, so it can lie. The network is the provider behind the address (Hetzner, Amazon, a home ISP). To see an exact IP, open the Cloudflare dashboard → Analytics → filter by network or country."
              es="El nombre del programa lo pone quien llama, así que puede mentir. La red es el proveedor detrás de la dirección (Hetzner, Amazon, un internet de casa). Para ver una IP exacta, abre el panel de Cloudflare → Analytics → filtra por red o país."
            />
          </aside>
        </section>
      ) : null}

      {/* Canario: las revisiones internas de cada 15 minutos (worker/canario.ts) */}
      <PanelCanario llave={llave} />

      {/* Día */}
      {p ? (
        <section aria-labelledby="h-dia" className="boleto p-4 px-6">
          <h2 id="h-dia" className="text-[20px] m-0 mb-2"><Bi en="Last 24 hours" es="Últimas 24 horas" /></h2>
          <p className="t-ui m-0 tabular-nums" data-testid="dia">
            <Bi
              en={`${fmt(p.dia.total)} requests · ${fmt(p.dia.s429)} slowed down · ${fmt(p.dia.s5)} server errors · ${fmt(p.dia.rechazos)} texts rejected · ${fmt(p.dia.mcp)} MCP calls`}
              es={`${fmt(p.dia.total)} peticiones · ${fmt(p.dia.s429)} frenadas · ${fmt(p.dia.s5)} errores del servidor · ${fmt(p.dia.rechazos)} textos rechazados · ${fmt(p.dia.mcp)} llamadas MCP`}
            />
          </p>
          <Bi
            as="p"
            className="t-ui t-suave m-0 mt-2 text-[14px]"
            en="Counts only what goes through the Worker (pages, API, MCP). Images, CSS and scripts come straight from Cloudflare's CDN and aren't counted here. Figures are approximate: a server that shuts down can lose a few seconds of counting."
            es="Cuenta solo lo que pasa por el Worker (páginas, API, MCP). Imágenes, CSS y scripts salen directo del CDN de Cloudflare y aquí no se cuentan. Las cifras son aproximadas: un servidor que se apaga puede perder unos segundos de conteo."
          />
        </section>
      ) : null}
    </div>
  );
}
