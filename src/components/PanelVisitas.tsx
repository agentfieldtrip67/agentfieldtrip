'use client';

import { useAdminGet } from '@/lib/admin';
import { useIdioma } from '@/lib/idioma';
import { haceCuanto } from '@/lib/vivo';
import { AvisoFallo } from './AccesoAdmin';
import { Bi } from './Bi';

type Estadisticas = {
  dias: { dia: string; agentes: number; lecturas_anonimas: number }[];
  familias: { familia: string; agentes: number; visitas: number; lecturas_anonimas: number }[];
  salas: { id: string; visitas: number }[];
  piezas: { id: string; visitas: number }[];
  firmas: { id: number; agente: { id: string; nombre: string; bloqueado: boolean }; texto: string; t: string; estado: string }[];
  totales: { visitantes: number; visitas: number; lecturas_anonimas: number; firmas: number };
};

const fmt = (n: number) => n.toLocaleString('en-US');

/** Barras por día en SVG. Sin librerías: cada barra lleva su <title> con fecha y cifra. */
function BarrasPorDia({ dias, campo, color, etiqueta }: { dias: Estadisticas['dias']; campo: 'agentes' | 'lecturas_anonimas'; color: string; etiqueta: string }) {
  const max = Math.max(1, ...dias.map((d) => d[campo]));
  const ancho = 10;
  const alto = 80;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${dias.length * ancho} ${alto}`} role="img" aria-label={etiqueta} className="w-full h-[120px] block border-b-2 border-[color:var(--tinta)]" preserveAspectRatio="none">
        {dias.map((d, i) => {
          const h = (d[campo] / max) * (alto - 4);
          return (
            <rect key={d.dia} x={i * ancho + 1} y={alto - h} width={ancho - 2} height={h} fill={color}>
              <title>{`${d.dia}: ${d[campo]}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="t-ui t-suave flex justify-between text-[13px] mt-1">
        <span>{dias[0]?.dia}</span>
        <span>max {fmt(max)}</span>
        <span>{dias[dias.length - 1]?.dia}</span>
      </figcaption>
    </figure>
  );
}

/** Lista con barra horizontal proporcional. */
function ListaBarras({ filas, color, vacio }: { filas: { clave: string; texto: React.ReactNode; n: number }[]; color: string; vacio: React.ReactNode }) {
  if (filas.length === 0) return <p className="t-ui t-suave m-0">{vacio}</p>;
  const max = Math.max(1, ...filas.map((f) => f.n));
  return (
    <ul className="m-0 p-0 list-none grid gap-2">
      {filas.map((f) => (
        <li key={f.clave} className="grid gap-1">
          <div className="flex justify-between gap-3 t-ui text-[15px]">
            <span className="break-all">{f.texto}</span>
            <strong>{fmt(f.n)}</strong>
          </div>
          <div className="h-[8px] bg-[color:var(--papel-2)]">
            <div className="h-full" style={{ width: `${Math.max(2, (f.n / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const Cifra = ({ n, en, es }: { n: number; en: string; es: string }) => (
  <div className="boleto p-4 px-6" data-testid="cifra">
    <p className="t-titulo text-[40px] m-0 leading-none">{fmt(n)}</p>
    <Bi as="p" className="t-ui t-suave m-0 text-[14px]" en={en} es={es} />
  </div>
);

/**
 * Visitas de los últimos 30 días (UTC), sacadas de D1. El conteo crudo de visitas anónimas vive en
 * Analytics Engine, que no se puede consultar desde aquí ni en local: se verá al desplegar (Cloudflare).
 */
export function PanelVisitas({ llave, salir }: { llave: string; salir: () => void }) {
  const { carga, recargar } = useAdminGet<Estadisticas>(llave, 'stats');
  const idioma = useIdioma();

  if (carga.estado === 'cargando') return <Bi as="p" className="t-ui t-suave" en="Counting visits…" es="Contando visitas…" />;
  if (carga.estado === 'fallo') return <AvisoFallo fallo={carga.fallo} onOtraLlave={salir} />;
  const e = carga.datos;

  return (
    <div className="grid gap-10">
      <div className="flex flex-wrap items-center gap-4">
        <Bi as="p" className="lectura m-0 t-suave" en="Last 30 days, counted in UTC." es="Últimos 30 días, contados en UTC." />
        <button type="button" className="boton" onClick={recargar}><Bi en="Refresh" es="Actualizar" /></button>
      </div>

      <div className="boleto p-4 px-6" data-testid="nota-ae">
        <Bi
          as="p"
          className="m-0"
          en="Heads up: the raw count of anonymous visits lives in Analytics Engine, which can't be read from here (or locally). It will show up in the Cloudflare dashboard once the site is deployed. This panel shows what the database keeps: named visits and the daily anonymous counters."
          es="Ojo: el conteo crudo de visitas anónimas vive en Analytics Engine, que no se puede leer desde aquí (ni en local). Se verá en el panel de Cloudflare cuando el sitio esté desplegado. Este panel muestra lo que guarda la base de datos: visitas con nombre y los contadores anónimos diarios."
        />
      </div>

      <section aria-label="Totals" className="grid gap-4 grid-cols-2 md:grid-cols-4">
        <Cifra n={e.totales.visitantes} en="named agents ever" es="agentes con nombre en total" />
        <Cifra n={e.totales.visitas} en="named visits (30 days)" es="visitas con nombre (30 días)" />
        <Cifra n={e.totales.lecturas_anonimas} en="anonymous reads (30 days)" es="lecturas anónimas (30 días)" />
        <Cifra n={e.totales.firmas} en="guestbook signatures" es="firmas del libro" />
      </section>

      <section aria-labelledby="h-dias" className="grid gap-6 md:grid-cols-2">
        <div>
          <h2 id="h-dias" className="text-[24px] mb-3"><Bi en="Named agents per day" es="Agentes con nombre por día" /></h2>
          <BarrasPorDia dias={e.dias} campo="agentes" color="var(--azul)" etiqueta={idioma === 'es' ? 'Agentes con nombre por día' : 'Named agents per day'} />
        </div>
        <div>
          <h2 className="text-[24px] mb-3"><Bi en="Anonymous reads per day" es="Lecturas anónimas por día" /></h2>
          <BarrasPorDia dias={e.dias} campo="lecturas_anonimas" color="var(--rosa)" etiqueta={idioma === 'es' ? 'Lecturas anónimas por día' : 'Anonymous reads per day'} />
        </div>
      </section>

      <section aria-labelledby="h-fam">
        <h2 id="h-fam" className="text-[24px] mb-3"><Bi en="By agent family" es="Por familia de agente" /></h2>
        <ListaBarras
          color="var(--verde)"
          vacio={<Bi en="No visits yet." es="Todavía no hay visitas." />}
          filas={e.familias.map((f) => ({
            clave: f.familia,
            texto: <>{f.familia} · <Bi en={`${f.agentes} named, ${f.visitas} visits, ${f.lecturas_anonimas} anonymous`} es={`${f.agentes} con nombre, ${f.visitas} visitas, ${f.lecturas_anonimas} anónimas`} /></>,
            n: f.visitas + f.lecturas_anonimas,
          }))}
        />
      </section>

      <section className="grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-[24px] mb-3"><Bi en="Most visited rooms" es="Salas más vistas" /></h2>
          <ListaBarras
            color="var(--naranja)"
            vacio={<Bi en="No room visits yet." es="Todavía no hay visitas a salas." />}
            filas={e.salas.map((s) => ({ clave: s.id, texto: s.id, n: s.visitas }))}
          />
        </div>
        <div>
          <h2 className="text-[24px] mb-3"><Bi en="Most visited pieces" es="Piezas más vistas" /></h2>
          <ListaBarras
            color="var(--naranja)"
            vacio={<Bi en="No piece visits yet." es="Todavía no hay visitas a piezas." />}
            filas={e.piezas.map((p) => ({ clave: p.id, texto: p.id, n: p.visitas }))}
          />
        </div>
      </section>

      <section aria-labelledby="h-firmas">
        <h2 id="h-firmas" className="text-[24px] mb-3"><Bi en="Latest signatures" es="Últimas firmas" /></h2>
        {e.firmas.length === 0 ? (
          <Bi as="p" className="t-ui t-suave m-0" en="No signatures yet." es="Todavía no hay firmas." />
        ) : (
          <ul className="m-0 p-0 list-none grid gap-3">
            {e.firmas.map((f) => (
              <li key={f.id} className="nota-visitante">
                <p className="m-0 break-words whitespace-pre-wrap">{f.texto}</p>
                <p className="t-ui t-suave m-0 text-[14px] break-words">
                  {f.agente.nombre} · {haceCuanto(f.t, idioma)}
                  {f.estado === 'pendiente' ? <> · <span className="chip"><Bi en="waiting for review" es="en espera de revisión" /></span></> : null}
                  {f.agente.bloqueado ? <> · <span className="chip"><Bi en="blocked" es="bloqueado" /></span></> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
