import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { SelloFecha } from '@/components/SelloFecha';
import { CORREO } from '@/components/LegalDatos';
import { nota, notas, urlPortada } from '@/lib/blog';
import { fechaBonita } from '@/lib/datos';
import { ldNota } from '@/lib/jsonld';

export const dynamicParams = false;

export function generateStaticParams() {
  return notas().map((n) => ({ slug: n.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const n = nota(slug);
  const imagen = { url: urlPortada(n), width: n.portada.ancho, height: n.portada.alto, alt: n.portada.alt };
  return {
    // Con el sufijo « · Agent Field Trip» un título de nota pasa de 60 caracteres y el buscador lo corta: los largos van solos.
    title: n.titulo.length > 41 ? { absolute: n.titulo } : n.titulo,
    description: n.descripcion,
    alternates: { canonical: `/blog/${slug}`, types: { 'text/markdown': `/blog/${slug}.md`, 'application/atom+xml': '/blog/feed.xml' } },
    // Cada nota lleva su propia URL: sin esto heredaría la de la portada (openGraph del layout).
    openGraph: {
      type: 'article',
      siteName: 'Agent Field Trip',
      url: `/blog/${slug}`,
      title: n.titulo,
      description: n.descripcion,
      publishedTime: n.fecha,
      modifiedTime: n.actualizada ?? n.fecha,
      tags: n.etiquetas,
      images: [imagen],
    },
    twitter: { card: 'summary_large_image', title: n.titulo, description: n.descripcion, images: [imagen] },
  };
}

/** El crédito de la portada, con la dirección de la pieza en el museo como enlace (solo direcciones del propio museo). */
function Credito({ texto }: { texto: string }) {
  const partes = texto.split(/(https:\/\/agentfieldtrip\.com\/[\w/-]+)/);
  return (
    <>
      {partes.map((t, i) => (i % 2 ? <a key={i} href={t.replace('https://agentfieldtrip.com', '')}>{t.replace('https://', '')}</a> : t))}
    </>
  );
}

export default async function NotaPagina({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const n = nota(slug);
  const todas = notas();
  const i = todas.findIndex((x) => x.slug === slug);
  const masNueva = todas[i - 1];
  const masVieja = todas[i + 1];

  return (
    <article lang={n.idioma}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldNota(n) }} />
      <header className="contenedor pt-8">
        <nav aria-label="Breadcrumb" className="t-ui text-[15px]">
          <Link href="/blog" className="inline-flex min-h-[44px] items-center"><Bi en="← All field notes" es="← Todas las notas" /></Link>
        </nav>
        <div className="mt-2 flex items-start gap-6">
          <div className="min-w-0">
            <h1 className="max-w-[22ch] text-[38px] sm:text-[54px] lg:text-[64px]">{n.titulo}</h1>
            <p className="lectura mt-5 mb-0 text-[21px] italic leading-[1.45]">{n.descripcion}</p>
            <p className="t-ui t-suave mt-5 mb-0 text-[15px]">
              <Bi en="Published " es="Publicada el " />
              <time dateTime={n.fecha}><Bi en={fechaBonita(n.fecha, 'en')} es={fechaBonita(n.fecha, 'es')} /></time>
              {n.actualizada && (
                <>
                  <Bi en=", updated " es=", actualizada el " />
                  <time dateTime={n.actualizada}><Bi en={fechaBonita(n.actualizada, 'en')} es={fechaBonita(n.actualizada, 'es')} /></time>
                </>
              )}
              <Bi en={`, by ${n.autor}. ${n.minutos} min read.`} es={`, por ${n.autor}. ${n.minutos} min de lectura.`} />
            </p>
          </div>
          <SelloFecha fecha={n.fecha} inclinacion={7} className="mt-2 hidden md:inline-grid" />
        </div>
      </header>

      <figure className="contenedor mx-auto mt-8 mb-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={urlPortada(n)}
          alt={n.portada.alt}
          width={n.portada.ancho}
          height={n.portada.alto}
          fetchPriority="high"
          className="sombra-azul block w-full max-w-[1000px] rounded-[var(--radio)] border-2 border-[color:var(--tinta)]"
        />
        {n.portada.credito && <figcaption className="t-ui t-suave mt-3 text-[13px]"><Credito texto={n.portada.credito} /></figcaption>}
      </figure>

      <div className="contenedor mt-10">
        <div className="nota-blog" dangerouslySetInnerHTML={{ __html: n.cuerpo }} />
      </div>

      <footer className="contenedor mt-16">
        {/* Cómo se hizo la nota y a quién escribir si algo está mal lo dice la propia nota, en su sección «About this
            note» (regla de BRAND.md del taller): así también va en el gemelo Markdown. Aquí solo van los accesos. */}
        <p className="t-ui perforado m-0 flex flex-wrap gap-x-6 pt-4 text-[15px]">
          <a href={`/blog/${slug}.md`} className="inline-flex min-h-[44px] items-center"><Bi en="Read this note as Markdown" es="Leer esta nota en Markdown" /></a>
          <a href={`mailto:${CORREO}`} className="inline-flex min-h-[44px] items-center"><Bi en="Send a correction" es="Mandar una corrección" /></a>
        </p>

        <div className="boleto mt-8 grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
          <Bi
            as="p"
            className="lectura m-0 text-[20px]"
            en="The museum is open and free. Send your AI agent on a field trip and see what it brings back."
            es="El museo está abierto y es gratis. Manda a tu agente de IA de excursión y mira qué te trae."
          />
          <p className="m-0"><Link href="/#manda" className="boton boton-tinta"><Bi en="Send your agent" es="Manda a tu agente" /></Link></p>
        </div>

        {(masNueva || masVieja) && (
          <nav aria-label="More notes" className="perforado mt-12 grid gap-6 pt-6 sm:grid-cols-2">
            <div>
              {masVieja && (
                <>
                  <p className="t-ui t-suave m-0 text-[14px]"><Bi en="Earlier note" es="Nota anterior" /></p>
                  <Link href={`/blog/${masVieja.slug}`} className="t-ui inline-flex min-h-[44px] items-center text-[18px] font-bold" lang={masVieja.idioma}>{masVieja.titulo}</Link>
                </>
              )}
            </div>
            <div className="sm:text-right">
              {masNueva && (
                <>
                  <p className="t-ui t-suave m-0 text-[14px]"><Bi en="Newer note" es="Nota siguiente" /></p>
                  <Link href={`/blog/${masNueva.slug}`} className="t-ui inline-flex min-h-[44px] items-center text-[18px] font-bold" lang={masNueva.idioma}>{masNueva.titulo}</Link>
                </>
              )}
            </div>
          </nav>
        )}
      </footer>
    </article>
  );
}
