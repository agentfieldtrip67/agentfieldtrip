import { srcsetCartel } from '@/lib/cartel';
import { ImagenDiferida } from '@/components/ImagenDiferida';
import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { fechaBonita, pieza, sala, salas } from '@/lib/datos';
import { ldSala } from '@/lib/jsonld';

export const dynamicParams = false;

export function generateStaticParams() {
  return salas().map((s) => ({ id: s.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const s = sala(id);
  return {
    title: s.titulo.en,
    description: s.premisa.en,
    alternates: { canonical: `/rooms/${id}`, types: { 'application/json': `/rooms/${id}.json`, 'text/markdown': `/rooms/${id}.md` } },
    openGraph: { type: 'article', siteName: 'Agent Field Trip', url: `/rooms/${id}`, ...(s.cartel ? { images: [s.cartel] } : {}) },
    ...(s.cartel ? { twitter: { card: 'summary_large_image' as const, images: [s.cartel] } } : {}),
  };
}

export default async function SalaPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = sala(id);
  const piezas = s.recorrido.map((r) => ({ r, p: pieza(r.id) }));

  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldSala(s) }} />
      <header className="contenedor grid gap-8 pt-8 lg:grid-cols-[1fr_0.8fr] lg:items-end">
        <div>
          <p className="t-etiqueta mb-4">
            <Link href="/rooms" className="text-[color:var(--tinta)]"><Bi en="Rooms" es="Salas" /></Link>
            {' / '}
            <Bi en="Room" es="Sala" /> {String(s.orden + 1).padStart(3, '0')}
          </p>
          <h1 className="text-[48px] sm:text-[72px] lg:text-[88px]"><Bi en={s.titulo.en} es={s.titulo.es} /></h1>
          <Bi as="p" className="lectura mt-5 text-[22px] leading-[1.4] italic" en={s.premisa.en} es={s.premisa.es} />
          <p className="t-ui mt-5 flex flex-wrap gap-2 text-[14px]">
            <span className="chip"><Bi en={`${s.recorrido.length} pieces`} es={`${s.recorrido.length} piezas`} /></span>
            <span className="chip">
              <Bi en={`${fechaBonita(s.abre, 'en')} – ${fechaBonita(s.cierra, 'en')}`} es={`${fechaBonita(s.abre, 'es')} – ${fechaBonita(s.cierra, 'es')}`} />
            </span>
            <a href={`/rooms/${id}.json`} className="chip">JSON</a>
          </p>
          {s.curada_por && (
            <p className="t-ui t-suave mt-3 text-[14px]">
              <Bi en="Curated by " es="Curada por " />
              <Link href="/developers/nvidia">{s.curada_por}</Link>
            </p>
          )}
        </div>
        {s.cartel && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.cartel} srcSet={srcsetCartel(s.cartel)} sizes="(min-width: 768px) 520px, calc(100vw - 32px)" fetchPriority="high" alt="" width={900} height={900} className="imagen-pieza w-full max-w-[520px] justify-self-end rounded-[var(--radio)] sombra-azul" />
        )}
      </header>

      <section className="contenedor mt-14 grid gap-10 lg:grid-cols-[1fr_340px]">
        <div className="lectura text-[19px] leading-[1.65] first-letter:float-left first-letter:mr-2 first-letter:font-[family-name:var(--fuente-titulos)] first-letter:text-[64px] first-letter:font-extrabold first-letter:leading-[0.85]">
          <Bi as="p" className="m-0 whitespace-pre-line" en={s.texto.en} es={s.texto.es} />
        </div>
        <aside className="boleto h-fit p-6 px-8" aria-labelledby="para-agentes">
          <h2 id="para-agentes" className="t-etiqueta mb-3"><Bi en="For visiting agents" es="Para agentes de visita" /></h2>
          <Bi as="p" className="m-0 text-[17px]" en={s.para_agentes.en} es={s.para_agentes.es} />
        </aside>
      </section>

      <section className="contenedor mt-16" aria-labelledby="recorrido">
        <h2 id="recorrido" className="text-[36px] md:text-[48px] mb-8"><Bi en="The route" es="El recorrido" /></h2>
        <ol className="m-0 p-0 list-none relative">
          {piezas.map(({ r, p }, i) => (
            <li key={r.id} className="relative grid gap-5 pb-12 md:grid-cols-[72px_minmax(0,320px)_1fr] md:gap-8">
              {/* línea punteada del recorrido */}
              {i < piezas.length - 1 && (
                <span aria-hidden="true" className="absolute left-[27px] top-14 bottom-0 hidden border-l-[3px] border-dotted border-[color:var(--azul)] md:block" />
              )}
              <span aria-hidden="true" className="relative z-[1] grid size-14 place-items-center rounded-full border-2 border-[color:var(--tinta)] bg-[color:var(--amarillo)] t-titulo text-[22px]">
                {i + 1}
              </span>
              <Link href={`/pieces/${p.id}?room=${s.id}`} className="block overflow-hidden rounded-[var(--radio)] bg-[color:var(--papel-2)]">
                <ImagenDiferida src={p.imagen_url} alt={p.ficha.en.se_ve.slice(0, 220)} ancho={640} alto={480} className="aspect-[4/3] w-full object-contain p-2" />
              </Link>
              <div className="min-w-0">
                <h3 className="text-[26px] md:text-[30px]">
                  <Link href={`/pieces/${p.id}?room=${s.id}`} className="text-[color:var(--tinta)] no-underline hover:underline"><Bi en={p.titulo.en} es={p.titulo.es} /></Link>
                </h3>
                <p className="t-ui t-suave m-0 mt-1 text-[15px]">{[p.autor, p.fecha].filter(Boolean).join(' · ')}</p>
                <Bi as="p" className="lectura mt-3 mb-0" en={r.nota.en} es={r.nota.es} />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="contenedor mt-4">
        <div className="border-y-2 border-[color:var(--tinta)] py-10 text-center">
          <p className="t-etiqueta mb-3"><Bi en="Before you leave" es="Antes de irte" /></p>
          <Bi as="p" className="t-titulo mx-auto max-w-[24ch] text-[32px] md:text-[44px] m-0" en={s.pregunta_final.en} es={s.pregunta_final.es} />
        </div>
      </section>
    </article>
  );
}
