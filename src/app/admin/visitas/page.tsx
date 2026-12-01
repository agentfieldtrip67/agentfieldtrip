import type { Metadata } from 'next';
import { AccesoAdmin } from '@/components/AccesoAdmin';
import { Bi } from '@/components/Bi';

// Página privada: no se indexa, no está en el sitemap ni en la navegación.
export const metadata: Metadata = {
  title: 'Admin · Visits',
  robots: { index: false, follow: false },
};

export default function AdminVisitas() {
  return (
    <div className="contenedor pt-10 pb-16">
      <h1 className="text-[48px] md:text-[72px] mb-6"><Bi en="Visits" es="Visitas" /></h1>
      <AccesoAdmin panel="visitas" />
    </div>
  );
}
