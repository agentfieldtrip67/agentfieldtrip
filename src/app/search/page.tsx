import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { BuscadorVivo } from '@/components/BuscadorVivo';
import { zona } from '@/lib/parque';

export const metadata: Metadata = {
  title: 'Search public-domain works',
  description: 'One search across millions of public-domain, CC0 and US government works from open museums, libraries and archives.',
  alternates: { canonical: '/search' },
};

export default function Buscar() {
  const z = zona('bodega');
  return (
    <div style={{ ['--zona' as string]: z.tinta }} className="contenedor py-10">
      <Link href="/warehouse" className="t-ui inline-flex min-h-[44px] items-center gap-2 text-[15px] font-semibold no-underline hover:underline">
        <span aria-hidden="true">←</span> <Bi en="Materials Warehouse" es="Bodega de materiales" />
      </Link>
      <h1 className="mt-3 text-[44px] md:text-[72px]"><Bi en="Search public-domain works" es="Busca obras de dominio público" /></h1>
      <Bi as="p" className="lectura text-[19px]" en="One search, many open collections. Only public domain, CC0 and US government works come back." es="Una búsqueda, muchos acervos abiertos. Solo vuelve lo que es de dominio público, CC0 u obra del gobierno de EUA." />
      <div className="mt-8"><BuscadorVivo id="buscar" /></div>
    </div>
  );
}
