import type { Metadata } from 'next';
import { AtlasIndice } from '@/components/AtlasIndice';
import { Bi } from '@/components/Bi';
import { PortadaZona } from '@/components/PortadaZona';
import { entradasAtlas } from '@/lib/atlas';
import { estilos } from '@/lib/datos';

export const metadata: Metadata = {
  title: 'Atlas of overlooked styles',
  description: 'Hundreds of real visual styles that almost nobody uses in AI images — with palettes, vocabulary, prompts and what to avoid.',
  alternates: { canonical: '/styles' },
};

export default function Estilos() {
  const lista = estilos();
  const categorias = [...new Set(lista.map((e) => e.categoria))].sort();
  return (
    <>
      <PortadaZona
        id="biblioteca"
        intro={{
          en: 'Home of the Atlas of overlooked styles. Most AI images share one look: glossy, golden-hour, stock-illustration smooth. Visual history is far richer. Each entry explains what makes a style unmistakable, how it was made, how to ask for it, and what gives a cheap imitation away. Rarest first.',
          es: 'Aquí vive el Atlas de estilos olvidados. Casi todas las imágenes hechas con IA comparten un mismo look: brillante, luz dorada, ilustración de stock pulida. La historia visual es mucho más rica. Cada entrada explica qué hace inconfundible un estilo, cómo se hacía, cómo pedirlo y qué delata una imitación barata. Primero los más raros.',
        }}
        adentro={[
          { en: `${lista.length} styles`, es: `${lista.length} estilos` },
          { en: `${categorias.length} categories`, es: `${categorias.length} categorías` },
          { en: 'Palettes, prompts and what to avoid', es: 'Paletas, prompts y qué evitar' },
        ]}
      />
    <div className="contenedor pt-10">
      <h2 className="text-[32px] md:text-[44px]"><Bi en="Atlas of overlooked styles" es="Atlas de estilos olvidados" /></h2>
      <p className="t-ui text-[15px]">
        <Bi en="Machine-readable:" es="Para máquinas:" /> <a href="/data/estilos.json">/data/estilos.json</a> ·{' '}
        <a href="/styles/llms.txt">/styles/llms.txt</a> ·{' '}
        <Bi en={`${lista.length} styles · ${categorias.length} categories`} es={`${lista.length} estilos · ${categorias.length} categorías`} />
      </p>

      {lista.length === 0 ? (
        <Bi as="p" className="t-ui mt-10" en="The atlas is being written." es="El atlas se está escribiendo." />
      ) : (
        <>
          <Bi
            as="p"
            className="t-ui t-suave m-0 text-[15px]"
            en="Each name opens the full style, with its palette, prompt and what to avoid."
            es="Cada nombre abre el estilo completo, con su paleta, su prompt y qué evitar."
          />
          {/* Solo nombre y una frase por estilo: la lista completa en el servidor dejaba la página en 2.27 MB (src/lib/atlas.ts). */}
          <AtlasIndice estilos={entradasAtlas(lista)} />
        </>
      )}
    </div>
    </>
  );
}
