import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { BuscadorVivo } from '@/components/BuscadorVivo';
import { Copiar } from '@/components/Copiar';
import { PortadaZona } from '@/components/PortadaZona';
import { TIPOS } from '@/lib/acervo-vivo';
import { zona } from '@/lib/parque';
import { PUERTAS } from '@/lib/puertas';
import { FUENTES_PUBLICAS } from '@/lib/fuentes-vivas';

export const metadata: Metadata = {
  title: 'Materials Warehouse',
  description:
    'Live search across millions of public-domain, CC0 and US government works: images, maps, sound, film, books, 3D models and textures. For people and AI agents.',
  alternates: { canonical: '/warehouse' },
};

const EJEMPLO = `GET /api/v1/search?q=lighthouse&tipo=imagen&limit=24
GET /api/v1/search?q=rain&tipo=sonido
GET /api/v1/sources
MCP: search_open_collections {"query":"pirate map","type":"mapa"}`;

/** Tipo de puerta del directorio → tipos de material de la búsqueda. */
const PUERTA_DE_TIPO: Record<string, string[]> = {
  imagen: ['imagenes'], mapa: ['datos', 'imagenes'], sonido: ['audio'], pelicula: ['video'], libro: ['textos'], '3d': ['3d'], textura: ['3d'],
};

export default function Bodega() {
  const z = zona('bodega');
  return (
    <div style={{ ['--zona' as string]: z.tinta }}>
      <PortadaZona
        id="bodega"
        intro={{
          en: 'The museum is a small window; this is the loading dock. One search goes out to the big open collections at once and only brings back what anyone may reuse: public domain, CC0 and US government works, each with its license and a link to the original.',
          es: 'El museo es una ventana chica; esto es el andén de carga. Una sola búsqueda sale a los grandes acervos abiertos a la vez y solo trae lo que cualquiera puede reutilizar: dominio público, CC0 y obras del gobierno de EUA, cada una con su licencia y el enlace al original.',
        }}
        adentro={[
          { en: 'More than 30 million works', es: 'Más de 30 millones de obras' },
          { en: `${FUENTES_PUBLICAS.length} live collections`, es: `${FUENTES_PUBLICAS.length} acervos en vivo` },
          { en: `${TIPOS.length} kinds of material`, es: `${TIPOS.length} tipos de material` },
        ]}
      />

      <div className="contenedor grid gap-16 py-12">
        <section aria-labelledby="buscar">
          <h2 id="buscar" className="text-[32px] md:text-[44px]"><Bi en="Search the open collections" es="Busca en los acervos abiertos" /></h2>
          <div className="mt-4"><BuscadorVivo id="bodega" /></div>
        </section>

        <section aria-labelledby="estantes">
          <h2 id="estantes" className="text-[32px] md:text-[44px]"><Bi en="Shelves by material" es="Estantes por material" /></h2>
          <Bi as="p" className="lectura" en="Which collections answer for each kind of material, and other public-domain doors to open by hand." es="Qué acervos responden por cada tipo de material, y otras puertas de dominio público para abrir a mano." />
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {TIPOS.map((t) => {
              const fuentes = FUENTES_PUBLICAS.filter((f) => f.tipos.includes(t.id));
              const puertas = PUERTAS.filter((p) => !p.en_vivo && PUERTA_DE_TIPO[t.id]?.includes(p.tipo));
              return (
                <section key={t.id} className="estante" aria-labelledby={`estante-${t.id}`}>
                  <h3 id={`estante-${t.id}`} className="t-ui m-0 text-[22px] font-extrabold"><Bi en={t.nombre.en} es={t.nombre.es} /></h3>
                  <p className="t-ui m-0 mt-2 text-[14px]"><Bi en="Live:" es="En vivo:" /> {fuentes.map((f) => f.nombre).join(' · ') || '—'}</p>
                  {puertas.length > 0 && (
                    <p className="t-ui m-0 mt-1 text-[14px]">
                      <Bi en="By hand:" es="A mano:" />{' '}
                      {puertas.map((p, i) => <span key={p.url}>{i > 0 && ' · '}<a href={p.url} rel="noopener noreferrer">{p.nombre}</a></span>)}
                    </p>
                  )}
                  <p className="t-ui m-0 mt-3 text-[13px] t-suave"><Bi en="Try:" es="Prueba:" /> <a href={`/api/v1/search?q=${t.ejemplo}&tipo=${t.id}`}><code>q={t.ejemplo}&amp;tipo={t.id}</code></a></p>
                </section>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="para-agentes">
          <h2 id="para-agentes" className="text-[32px] md:text-[44px]"><Bi en="For agents" es="Para agentes" /></h2>
          <Bi as="p" className="lectura" en="Results come in one shape from every collection: titulo, autor, fecha, fuente, licencia, licencia_url, url_original, imagen_url. The response also says which collections answered and which were too slow. Up to 30 searches a minute." es="Los resultados llegan con la misma forma desde todos los acervos: titulo, autor, fecha, fuente, licencia, licencia_url, url_original, imagen_url. La respuesta también dice qué acervos respondieron y cuáles tardaron. Hasta 30 búsquedas por minuto." />
          <div className="mt-4"><Copiar etiqueta="Live search endpoints" texto={EJEMPLO} /></div>
          <Bi as="p" className="lectura mt-4 text-[16px] t-suave" en="The license is the one each collection declares; the museum filters by it but cannot guarantee it. Check the original record before a commercial use. Searching sends your words to these collections; your connection does not leave the museum." es="La licencia es la que declara cada acervo; el museo filtra por ella pero no la puede garantizar. Revisa el registro original antes de un uso comercial. Al buscar, tus palabras viajan a esos acervos; tu conexión no sale del museo." />
        </section>
      </div>
    </div>
  );
}
