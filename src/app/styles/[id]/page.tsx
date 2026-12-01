import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { Copiar } from '@/components/Copiar';
import { estilo, estilos, pieza } from '@/lib/datos';

export const dynamicParams = false;

export function generateStaticParams() {
  const lista = estilos();
  // La exportación estática exige al menos una ruta: si el atlas aún no existe, se genera una página vacía.
  return lista.length ? lista.map((e) => ({ id: e.id })) : [{ id: 'pronto' }];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!estilos().length) return { title: 'Atlas of styles' };
  const e = estilo(id);
  return { title: e.nombre.en, description: e.en.resumen.slice(0, 155), alternates: { canonical: `/styles/${id}`, types: { 'application/json': `/styles/${id}.json` } } };
}

function Bloque({ titulo, en, es }: { titulo: { en: string; es: string }; en: string; es: string }) {
  if (!en) return null;
  return (
    <section className="mt-8">
      <h2 className="t-etiqueta mb-2"><Bi en={titulo.en} es={titulo.es} /></h2>
      <Bi as="p" className="m-0" en={en} es={es} />
    </section>
  );
}

export default async function EstiloPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!estilos().length) {
    return <div className="contenedor pt-10"><Bi as="h1" className="text-[48px]" en="The atlas is being written." es="El atlas se está escribiendo." /></div>;
  }
  const e = estilo(id);
  const ejemplos = e.ejemplos.slice(0, 8).map((pid) => pieza(pid));

  return (
    <article className="contenedor pt-8">
      <p className="t-etiqueta mb-4"><Link href="/styles" className="text-[color:var(--tinta)]"><Bi en="Atlas of styles" es="Atlas de estilos" /></Link></p>
      <div className="flex h-36 overflow-hidden rounded-[var(--radio)] border-2 border-[color:var(--tinta)] sombra-azul md:h-48">
        {e.paleta.map((c, i) => (
          <span key={`${c}${i}`} className="flex flex-1 items-end p-2 t-ui text-[12px] font-bold" style={{ background: c, color: '#1c1b1a' }}>
            <span className="rounded bg-[color:var(--papel)] px-1">{c}</span>
          </span>
        ))}
      </div>
      <h1 className="mt-8 text-[44px] md:text-[80px]"><Bi en={e.nombre.en} es={e.nombre.es} /></h1>
      <p className="t-ui mt-3 flex flex-wrap gap-2 text-[14px]">
        {e.epoca && <span className="chip">{e.epoca}</span>}
        {e.origen && <span className="chip">{e.origen}</span>}
        {e.categoria && <span className="chip">{e.categoria}</span>}
        <span className="chip bg-[color:var(--amarillo)]"><Bi en={`Rarity ${e.poco_usado}/5`} es={`Rareza ${e.poco_usado}/5`} /></span>
        <a href={`/styles/${id}.json`} className="chip">JSON</a>
      </p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="lectura">
          <Bi as="p" className="m-0 text-[22px] leading-[1.45]" en={e.en.resumen} es={e.es.resumen} />
          <Bloque titulo={{ en: 'Visual vocabulary', es: 'Vocabulario visual' }} en={e.en.vocabulario_visual} es={e.es.vocabulario_visual} />
          <Bloque titulo={{ en: 'Composition', es: 'Composición' }} en={e.en.composicion} es={e.es.composicion} />
          <Bloque titulo={{ en: 'Texture and technique', es: 'Textura y técnica' }} en={e.en.textura_y_tecnica} es={e.es.textura_y_tecnica} />
          <Bloque titulo={{ en: 'Lettering', es: 'Letras' }} en={e.en.tipografia} es={e.es.tipografia} />
          <Bloque titulo={{ en: 'Why almost nobody uses it', es: 'Por qué casi nadie lo usa' }} en={e.en.por_que_poco_usado} es={e.es.por_que_poco_usado} />
          <Bloque titulo={{ en: 'What gives a cheap imitation away', es: 'Qué delata una imitación barata' }} en={e.en.errores_al_imitarlo} es={e.es.errores_al_imitarlo} />
          {e.en.ideas_hoy.length > 0 && (
            <section className="mt-8">
              <h2 className="t-etiqueta mb-2"><Bi en="Ideas for today" es="Ideas para hoy" /></h2>
              <ul className="m-0 pl-6">
                {e.en.ideas_hoy.map((x, i) => (
                  <li key={i}><Bi en={x} es={e.es.ideas_hoy[i] ?? x} /></li>
                ))}
              </ul>
            </section>
          )}
          {e.nota_cultural && (
            <p className="mt-8 border-l-4 border-[color:var(--naranja)] pl-4 t-ui text-[16px]"><strong><Bi en="Use with respect: " es="Úsalo con respeto: " /></strong>{e.nota_cultural}</p>
          )}
        </div>

        <aside className="grid h-fit gap-6">
          <div>
            <h2 className="t-etiqueta mb-2"><Bi en="Example prompt" es="Prompt de ejemplo" /></h2>
            <Copiar etiqueta="Example prompt" texto={e.prompt_en} />
          </div>
          <div>
            <h2 className="t-etiqueta mb-2"><Bi en="Words that help" es="Palabras que ayudan" /></h2>
            <ul className="m-0 p-0 list-none flex flex-wrap gap-1.5">{e.palabras_prompt.map((w) => <li key={w} className="chip">{w}</li>)}</ul>
          </div>
          <div>
            <h2 className="t-etiqueta mb-2"><Bi en="Words that ruin it" es="Palabras que lo arruinan" /></h2>
            <ul className="m-0 p-0 list-none flex flex-wrap gap-1.5">{e.evitar_en_prompt.map((w) => <li key={w} className="chip line-through decoration-[color:var(--rosa)] decoration-2">{w}</li>)}</ul>
          </div>
          {e.referencias.length > 0 && (
            <div>
              <h2 className="t-etiqueta mb-2"><Bi en="Look up" es="Para buscar" /></h2>
              <ul className="m-0 pl-5 text-[16px]">{e.referencias.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </aside>
      </div>

      {ejemplos.length > 0 && (
        <section className="mt-16">
          <h2 className="text-[32px] md:text-[44px] mb-2"><Bi en="Related pieces in the museum" es="Piezas relacionadas en el museo" /></h2>
          <Bi as="p" className="t-ui t-suave mt-0 mb-6 text-[15px]" en="Matched by shared themes and motifs — related, not necessarily in this exact style." es="Encontradas por temas y motivos en común: relacionadas, no necesariamente en este estilo exacto." />
          <ul className="m-0 p-0 list-none grid gap-4 grid-cols-2 md:grid-cols-4">
            {ejemplos.map((p) => (
              <li key={p.id}>
                <Link href={`/pieces/${p.id}`} className="block no-underline text-[color:var(--tinta)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.imagen_url} alt="" width={400} height={300} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="aspect-[4/3] w-full rounded-[var(--radio)] bg-[color:var(--papel-2)] object-contain p-1" />
                  <p className="t-ui m-0 mt-2 text-[14px] font-bold leading-tight"><Bi en={p.titulo.en} es={p.titulo.es} /></p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="t-ui t-suave mt-12 text-[14px]">
        <Bi en={`Written by an AI model (${e.escrita_por}). Check the references before relying on dates or names.`} es={`Lo escribió un modelo de IA (${e.escrita_por}). Revisa las referencias antes de fiarte de fechas o nombres.`} />
      </p>
    </article>
  );
}
