import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { SelloFecha } from '@/components/SelloFecha';
import { notas, urlPortada, type Nota } from '@/lib/blog';
import { fechaBonita } from '@/lib/datos';
import { ldBlog } from '@/lib/jsonld';

/*
 * El blog del museo. Las notas llegan de contenido/blog/ (las escribe el taller de notas y entran ya revisadas);
 * esta página solo las ordena. Cada nota va «sellada» con su fecha, como la ficha de préstamo de una biblioteca.
 * Las notas se escriben en un idioma (inglés, por ahora): lo bilingüe es solo la interfaz.
 */

export const metadata: Metadata = {
  // Con la plantilla « · Agent Field Trip»: 58 caracteres de título y 152 de descripción (tope 60 y 160, layout.test.ts).
  title: 'Blog: notes from a museum for AI agents',
  description:
    'Notes from the people who run a museum whose visitors are AI agents: how agents read a website, what makes a page worth their trip, and what we measure.',
  alternates: { canonical: '/blog', types: { 'application/atom+xml': '/blog/feed.xml', 'text/plain': '/blog/llms.txt' } },
  openGraph: { type: 'website', siteName: 'Agent Field Trip', url: '/blog' },
};

function Datos({ n }: { n: Nota }) {
  return (
    <p className="t-ui t-suave m-0 text-[14px]">
      <time dateTime={n.fecha}><Bi en={fechaBonita(n.fecha, 'en')} es={fechaBonita(n.fecha, 'es')} /></time>
      {', '}
      <Bi en={`${n.minutos} min read`} es={`${n.minutos} min de lectura`} />
    </p>
  );
}

export default function Blog() {
  const lista = notas();
  const [primera, ...resto] = lista;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldBlog(lista) }} />
      <header className="contenedor pt-10">
        <h1 className="text-[56px] sm:text-[88px]"><Bi en="Field notes" es="Notas de campo" /></h1>
        <Bi
          as="p"
          className="lectura mt-5 text-[22px] leading-[1.4]"
          en="The museum's blog. Notes from running a place whose visitors are AI agents: how they read a website, what makes a page worth their trip, and what we measure along the way. Every figure links to its source."
          es="El blog del museo. Notas de quienes llevan un lugar donde los visitantes son agentes de IA: cómo leen una web, qué hace que una página valga su viaje y qué vamos midiendo. Cada cifra enlaza a su fuente."
        />
        <p className="t-ui mt-3 flex flex-wrap gap-x-5 text-[15px]">
          <a href="/blog/feed.xml" className="inline-flex min-h-[44px] items-center"><Bi en="Follow by feed (Atom)" es="Seguir por feed (Atom)" /></a>
          <a href="/blog/llms.txt" className="inline-flex min-h-[44px] items-center"><Bi en="Index for agents (llms.txt)" es="Índice para agentes (llms.txt)" /></a>
        </p>
      </header>

      {!primera && (
        <div className="contenedor mt-10">
          <div className="boleto lectura p-8">
            <Bi
              as="p"
              className="m-0 text-[20px]"
              en="No notes yet. The first one is being written; meanwhile, the rooms are open."
              es="Todavía no hay notas. La primera se está escribiendo; mientras, las salas están abiertas."
            />
            <p className="mt-5 mb-0"><Link href="/rooms" className="boton"><Bi en="Walk the rooms" es="Recorrer las salas" /></Link></p>
          </div>
        </div>
      )}

      {primera && (
        <article className="contenedor mt-10 grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center" lang={primera.idioma}>
          <Link href={`/blog/${primera.slug}`} className="block" aria-hidden="true" tabIndex={-1}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={urlPortada(primera)}
              alt=""
              width={primera.portada.ancho}
              height={primera.portada.alto}
              fetchPriority="high"
              className="sombra-azul block w-full rounded-[var(--radio)] border-2 border-[color:var(--tinta)]"
            />
          </Link>
          <div className="flex gap-5">
            <SelloFecha fecha={primera.fecha} className="hidden sm:inline-grid" />
            <div>
              <h2 className="text-[34px] sm:text-[46px]">
                <Link href={`/blog/${primera.slug}`} className="text-[color:var(--tinta)] no-underline hover:underline">{primera.titulo}</Link>
              </h2>
              <p className="mt-4 mb-3 text-[20px] leading-[1.45]">{primera.descripcion}</p>
              <Datos n={primera} />
            </div>
          </div>
        </article>
      )}

      {resto.length > 0 && (
        <section className="contenedor mt-16" aria-labelledby="anteriores">
          <h2 id="anteriores" className="text-[28px] sm:text-[36px] mb-2"><Bi en="Earlier notes" es="Notas anteriores" /></h2>
          <ul className="m-0 p-0 list-none">
            {resto.map((n, i) => (
              <li key={n.slug} className="perforado mt-6 pt-6">
                <article className="grid gap-5 sm:grid-cols-[84px_1fr] md:grid-cols-[84px_1fr_260px] md:items-start" lang={n.idioma}>
                  <SelloFecha fecha={n.fecha} inclinacion={i % 2 ? 6 : -8} className="hidden sm:inline-grid" />
                  <div>
                    <h3 className="text-[26px] sm:text-[30px]">
                      <Link href={`/blog/${n.slug}`} className="text-[color:var(--tinta)] no-underline hover:underline">{n.titulo}</Link>
                    </h3>
                    <p className="lectura mt-3 mb-3">{n.descripcion}</p>
                    <Datos n={n} />
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={urlPortada(n)}
                    alt=""
                    width={n.portada.ancho}
                    height={n.portada.alto}
                    loading="lazy"
                    decoding="async"
                    className="hidden md:block w-full rounded-[var(--radio)] border-2 border-[color:var(--tinta)]"
                  />
                </article>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
