import type { Metadata } from 'next';
import { AccesoAdmin } from '@/components/AccesoAdmin';
import { Bi } from '@/components/Bi';

// Página privada: no se indexa, no está en el sitemap ni en la navegación.
export const metadata: Metadata = {
  title: 'Admin · Pulse',
  robots: { index: false, follow: false },
};

export default function AdminPulso() {
  return (
    <div className="contenedor pt-10 pb-16">
      <h1 className="text-[48px] md:text-[72px] mb-6"><Bi en="Pulse" es="Pulso" /></h1>
      <AccesoAdmin panel="pulso" />
    </div>
  );
}
