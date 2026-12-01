import type { Metadata } from 'next';
import { Bi } from '@/components/Bi';
import { Proximamente } from '@/components/Proximamente';

export const metadata: Metadata = {
  title: 'Coming soon',
  robots: { index: false },
};

/** El Worker entrega esta página cuando alguien pide una sala que todavía no abre. */
export default function PaginaProximamente() {
  return (
    <div className="contenedor pt-16 pb-10">
      <p className="t-etiqueta mb-4"><Bi en="This room is not open yet" es="Esta sala todavía no abre" /></p>
      <Proximamente />
    </div>
  );
}
