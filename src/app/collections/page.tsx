import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { PUERTAS, TIPOS_PUERTA, type Puerta } from '@/lib/puertas';
import { PortadaZona } from '@/components/PortadaZona';

export const metadata: Metadata = {
  title: 'Open collections',
  description: 'Doors to millions of public-domain and CC0 images, films, sounds, books, data and 3D models, with a live search from the Warehouse.',
  alternates: { canonical: '/collections' },
};

export default function Acervos() {
  const tipos = Object.keys(TIPOS_PUERTA) as Puerta['tipo'][];
  return (
    <>
      <PortadaZona
        id="puerto"
        intro={{
          en: 'This museum is a small window. From this harbor, boats leave for millions of works anyone can use: public domain, CC0 or US government works. Where a collection also holds works with other licenses, use its public-domain filter, or search it from the Warehouse, which only brings back public-domain works.',
          es: 'Este museo es una ventana chica. De este puerto salen barcos a millones de obras que cualquiera puede usar: dominio público, CC0 u obras del gobierno de EUA. Donde un acervo también guarda obras con otras licencias, usa su filtro de dominio público, o búscalo desde la Bodega, que solo trae obras de dominio público.',
        }}
        adentro={[
          { en: `${PUERTAS.length} open collections`, es: `${PUERTAS.length} acervos abiertos` },
          { en: `${PUERTAS.filter((p) => p.api).length} with an API`, es: `${PUERTAS.filter((p) => p.api).length} con API` },
          { en: tipos.length + ' kinds: images, film, sound, books…', es: tipos.length + ' tipos: imágenes, cine, sonido, libros…' },
        ]}
      >
        <a href="/warehouse" className="boton boton-tinta"><Bi en="Search them all at once in the Warehouse →" es="Búscalos todos a la vez en la Bodega →" /></a>
      </PortadaZona>
    <div className="contenedor pt-10">
      <p className="t-ui text-[15px]"><Bi en="Machine-readable:" es="Para máquinas:" /> <a href="/data/puertas.json">/data/puertas.json</a></p>

      {tipos.map((t) => {
        const lista = PUERTAS.filter((p) => p.tipo === t);
        if (!lista.length) return null;
        return (
          <section key={t} className="mt-12">
            <h2 className="text-[30px] md:text-[40px] mb-4"><Bi en={TIPOS_PUERTA[t].en} es={TIPOS_PUERTA[t].es} /></h2>
            <ul className="m-0 p-0 list-none border-t-2 border-[color:var(--tinta)]">
              {lista.map((p) => (
                <li key={p.url} className="grid gap-2 border-b-2 border-dashed border-[color-mix(in_srgb,var(--tinta)_30%,transparent)] py-4 md:grid-cols-[1fr_1.4fr_auto] md:items-baseline md:gap-6">
                  <a href={p.url} className="t-ui text-[19px] font-bold">{p.nombre}</a>
                  <Bi as="p" className="m-0" en={p.hay.en} es={p.hay.es} />
                  <div className="flex flex-wrap gap-1.5 md:justify-end">
                    <span className={`chip ${p.mixta ? '' : 'bg-[color:var(--amarillo)]'}`}>{p.licencia}</span>
                    {p.api && <a href={p.api} className="chip">API</a>}
                    {p.en_vivo && <a href="/warehouse" className="chip bg-[color:var(--papel-2)]"><Bi en="live here" es="en vivo aquí" /></a>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
    </>
  );
}
