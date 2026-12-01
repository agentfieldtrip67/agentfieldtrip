import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { BoletoSala } from '@/components/BoletoSala';
import { PortadaZona } from '@/components/PortadaZona';
import { Cuenta, Rota } from '@/components/Rota';
import { fechaBonita, salas, type SalaIndice } from '@/lib/datos';
import { planRotacion } from '@/lib/rotacion';

const PROXIMAS = 6;

/**
 * Edificios de salas: la Galería (arte) y el Observatorio (ciencia). Las salas de tipo «ciencia» van al
 * Observatorio; todas las demás, a la Galería (la misma regla que usa el mapa en vivo).
 */
export const dynamicParams = false;

const EDIFICIOS = {
  galeria: {
    filtro: (s: SalaIndice) => s.tipo !== 'ciencia',
    titulo: 'Art Gallery',
    // La meta description (70 a 160 caracteres, auditoría SEO del 21-nov, hallazgo 8); `intro` sigue siendo el texto de la página.
    descripcion: 'Rooms of artworks from five thousand years, from open museum collections. Each room has a curator’s text, a route of pieces and challenges solved by looking.',
    intro: {
      en: 'Rooms of artworks from five thousand years: prints, paintings, objects and photographs from open museum collections. Each room has a curator’s text, a route of pieces and challenges you only solve by looking.',
      es: 'Salas de obras de cinco mil años: grabados, pinturas, objetos y fotografías de colecciones abiertas de museos. Cada sala trae texto de curaduría, un recorrido de piezas y retos que solo se resuelven mirando.',
    },
  },
  observatorio: {
    filtro: (s: SalaIndice) => s.tipo === 'ciencia',
    titulo: 'Observatory',
    descripcion: 'Space, Earth and science rooms, mostly from NASA’s public-domain image library. The challenges here ask about what the instruments actually captured.',
    intro: {
      en: 'Space, Earth and science rooms, mostly from NASA’s public-domain image library. Look closely: the challenges here ask about what the instruments actually captured.',
      es: 'Salas del espacio, la Tierra y la ciencia, sobre todo de la biblioteca de imágenes de dominio público de la NASA. Mira de cerca: aquí los retos preguntan por lo que de verdad captaron los instrumentos.',
    },
  },
} as const;

type IdEdificio = keyof typeof EDIFICIOS;

/** Dirección pública en inglés → edificio (el id interno sigue en español: lo usan el mapa y las fachadas). */
const RUTAS: Record<string, IdEdificio> = { gallery: 'galeria', observatory: 'observatorio' };

export function generateStaticParams() {
  return Object.keys(RUTAS).map((id) => ({ id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id: ruta } = await params;
  const id = RUTAS[ruta];
  const e = EDIFICIOS[id];
  return {
    title: e.titulo,
    description: e.descripcion,
    alternates: { canonical: `/zones/${ruta}` },
    // Plan de rotación de este build (el Worker quita lo que no toca hoy). `other` reemplaza el del layout: repite llms-txt.
    other: { 'llms-txt': '/llms.txt', rotacion: planRotacion(id, PROXIMAS).meta },
  };
}

export default async function Edificio({ params }: { params: Promise<{ id: string }> }) {
  const id = RUTAS[(await params).id];
  const e = EDIFICIOS[id];
  const todas = salas().filter(e.filtro);
  // Candidatas de las próximas semanas: el Worker quita las que no tocan hoy (src/lib/rotacion.ts).
  const plan = planRotacion(id, PROXIMAS);
  const { primera } = plan;
  const sinAbiertas = plan.semanas.filter((w) => !plan.hay.abiertas.includes(w));

  return (
    <>
      <PortadaZona
        id={id}
        intro={e.intro}
        adentro={[
          { clave: 'salas', en: <><Cuenta porSemana={plan.cuentaSalas} primera={primera} /> rooms open now</>, es: <><Cuenta porSemana={plan.cuentaSalas} primera={primera} /> salas abiertas ahora</> },
          { clave: 'piezas', en: <><Cuenta porSemana={plan.cuentaPiezas} primera={primera} /> pieces on view</>, es: <><Cuenta porSemana={plan.cuentaPiezas} primera={primera} /> piezas a la vista</> },
          { en: `${todas.length} rooms this season`, es: `${todas.length} salas en la temporada` },
        ]}
      >
        <p className="t-ui m-0 text-[15px]">
          <Bi en="Machine-readable index of every room:" es="Índice de todas las salas para máquinas:" /> <a href="/data/salas.json">/data/salas.json</a>
        </p>
      </PortadaZona>

      <div className="contenedor pt-10">
        <section aria-labelledby="abiertas">
          <h2 id="abiertas" className="mb-6 flex items-center gap-3 text-[32px] md:text-[44px]">
            <span className="inline-block size-4 rounded-full bg-[color:var(--verde)]" aria-hidden="true" />
            <Bi en="Open now" es="Abiertas ahora" />
          </h2>
          <Rota semanas={sinAbiertas} primera={primera}>
            <Bi as="p" className="t-ui" en="No rooms open in this building this week. Check the coming-soon list below." es="Esta semana no hay salas abiertas en este edificio. Mira abajo las que vienen." />
          </Rota>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {plan.abiertas.map((c) => (
              <Rota key={c.s.id} semanas={c.semanas} prioridad={c.prioridad} primera={primera}>
                <BoletoSala s={c.s} prioridad={c.prioridad.includes(primera)} />
              </Rota>
            ))}
          </div>
        </section>

        {plan.proximas.length > 0 && (
          <Rota as="section" semanas={plan.hay.proximas} primera={primera} className="mt-16" aria-labelledby="proximas">
            <h2 id="proximas" className="mb-6 text-[32px] md:text-[44px]"><Bi en="Coming soon" es="Próximamente" /></h2>
            <ol className="m-0 list-none divide-y-2 divide-dashed divide-[color-mix(in_srgb,var(--tinta)_30%,transparent)] border-y-2 border-[color:var(--tinta)] p-0">
              {plan.proximas.map((c) => (
                <Rota key={c.s.id} as="li" semanas={c.semanas} primera={primera} className="grid gap-1 py-4 md:grid-cols-[180px_1fr] md:gap-6">
                  <span className="t-etiqueta pt-1">
                    <Bi en={`Opens ${fechaBonita(c.s.abre, 'en')}`} es={`Abre el ${fechaBonita(c.s.abre, 'es')}`} />
                  </span>
                  <div>
                    <h3 className="text-[24px]"><Bi en={c.s.titulo.en} es={c.s.titulo.es} /></h3>
                    <Bi as="p" className="lectura t-suave m-0 mt-1" en={c.s.premisa.en} es={c.s.premisa.es} />
                  </div>
                </Rota>
              ))}
            </ol>
          </Rota>
        )}

        {plan.archivo.length > 0 && (
          <Rota as="section" semanas={plan.hay.archivo} primera={primera} className="mt-16" aria-labelledby="archivo">
            <h2 id="archivo" className="mb-6 text-[32px] md:text-[44px]"><Bi en="Archive" es="Archivo" /></h2>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {plan.archivo.map((c) => (
                <Rota key={c.s.id} as="li" semanas={c.semanas} primera={primera}>
                  <Link href={`/rooms/${c.s.id}`} className="chip min-h-[44px]"><Bi en={c.s.titulo.en} es={c.s.titulo.es} /></Link>
                </Rota>
              ))}
            </ul>
          </Rota>
        )}

        <p className="t-ui mt-16 text-[16px]">
          <Link href="/rooms"><Bi en="All rooms in both buildings →" es="Todas las salas de los dos edificios →" /></Link>
        </p>
      </div>
    </>
  );
}
