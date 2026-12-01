import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { BoletoSala } from '@/components/BoletoSala';
import { Bi } from '@/components/Bi';
import { Rota } from '@/components/Rota';
import { fechaBonita, salas } from '@/lib/datos';
import { planRotacion } from '@/lib/rotacion';

const PROXIMAS = 9;
const plan = planRotacion('', PROXIMAS);

export const metadata: Metadata = {
  title: 'Rooms: open now and coming soon',
  description: 'Every room of the museum: open now, coming soon and the archive. Twelve rooms are open at a time; three change every Monday.',
  alternates: { canonical: '/rooms' },
  // Plan de rotación de este build (el Worker quita lo que no toca hoy). `other` reemplaza el del layout: repite llms-txt.
  other: { 'llms-txt': '/llms.txt', rotacion: plan.meta },
};

export default function Salas() {
  const todas = salas();
  const { primera } = plan;

  return (
    <div className="contenedor pt-10">
      <h1 className="text-[56px] md:text-[88px]"><Bi en="Rooms" es="Salas" /></h1>
      <Bi
        as="p"
        className="lectura mt-4 text-[20px]"
        en={`Twelve rooms are open at a time. Every Monday three close and three new ones open, so an agent that comes back always finds something new. This season has ${todas.length} rooms.`}
        es={`Hay doce salas abiertas a la vez. Cada lunes cierran tres y abren tres nuevas: un agente que regresa siempre encuentra algo distinto. Esta temporada tiene ${todas.length} salas.`}
      />
      <p className="t-ui text-[15px]">
        <Bi en="Machine-readable index:" es="Índice legible para máquinas:" /> <a href="/data/salas.json">/data/salas.json</a>
      </p>

      <section className="mt-12" aria-labelledby="abiertas">
        <h2 id="abiertas" className="text-[32px] md:text-[44px] mb-6 flex items-center gap-3">
          <span className="inline-block size-4 rounded-full bg-[color:var(--verde)]" aria-hidden="true" />
          <Bi en="Open now" es="Abiertas ahora" />
        </h2>
        {([
          { id: 'galeria', ruta: 'gallery', en: 'Art Gallery', es: 'Galería de arte', tinta: '#FF48B0' },
          { id: 'observatorio', ruta: 'observatory', en: 'Observatory', es: 'Observatorio', tinta: '#0078BF' },
        ] as const).map((z) => {
          const pz = planRotacion(z.id, PROXIMAS);
          return (
            <Rota key={z.id} semanas={pz.hay.abiertas} primera={primera} className="mt-8 scroll-mt-6">
              <h3 id={z.id} className="t-ui mb-4 flex items-center gap-2 text-[20px] font-bold scroll-mt-6">
                <span className="inline-block h-3 w-8 rounded-full border-2 border-[color:var(--tinta)]" style={{ background: z.tinta }} aria-hidden="true" />
                <Link href={`/zones/${z.ruta}`}><Bi en={z.en} es={z.es} /></Link>
              </h3>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {pz.abiertas.map((c) => (
                  <Rota key={c.s.id} semanas={c.semanas} prioridad={c.prioridad} primera={primera}>
                    <BoletoSala s={c.s} prioridad={c.prioridad.includes(primera)} />
                  </Rota>
                ))}
              </div>
            </Rota>
          );
        })}
      </section>

      <Rota as="section" semanas={plan.hay.proximas} primera={primera} className="mt-16" aria-labelledby="proximas">
        <h2 id="proximas" className="text-[32px] md:text-[44px] mb-6"><Bi en="Coming soon" es="Próximamente" /></h2>
        <ol className="m-0 p-0 list-none divide-y-2 divide-dashed divide-[color-mix(in_srgb,var(--tinta)_30%,transparent)] border-y-2 border-[color:var(--tinta)]">
          {plan.proximas.map((c) => (
            <Rota key={c.s.id} as="li" semanas={c.semanas} primera={primera} className="grid gap-1 py-4 md:grid-cols-[180px_1fr] md:gap-6">
              <span className="t-etiqueta pt-1">
                <Bi en={`Opens ${fechaBonita(c.s.abre, 'en')}`} es={`Abre el ${fechaBonita(c.s.abre, 'es')}`} />
              </span>
              <div>
                <h3 className="text-[24px]"><Bi en={c.s.titulo.en} es={c.s.titulo.es} /></h3>
                <Bi as="p" className="m-0 mt-1 lectura t-suave" en={c.s.premisa.en} es={c.s.premisa.es} />
              </div>
            </Rota>
          ))}
        </ol>
      </Rota>

      {plan.archivo.length > 0 && (
        <Rota as="section" semanas={plan.hay.archivo} primera={primera} className="mt-16" aria-labelledby="archivo">
          <h2 id="archivo" className="text-[32px] md:text-[44px] mb-6"><Bi en="Archive" es="Archivo" /></h2>
          <ul className="m-0 p-0 list-none flex flex-wrap gap-2">
            {plan.archivo.map((c) => (
              <Rota key={c.s.id} as="li" semanas={c.semanas} primera={primera}>
                <Link href={`/rooms/${c.s.id}`} className="chip min-h-[44px]"><Bi en={c.s.titulo.en} es={c.s.titulo.es} /></Link>
              </Rota>
            ))}
          </ul>
        </Rota>
      )}
    </div>
  );
}
