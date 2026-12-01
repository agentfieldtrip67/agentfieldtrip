import type { Metadata } from 'next';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';

// Un 404 no tiene dirección propia: sin esto heredaba del layout el canónico de la portada y og:url «./», que Next
// resuelve como /_not-found (verificación del 22-nov). Next ya le pone noindex. Prueba: src/app/not-found.test.ts.
export const metadata: Metadata = {
  alternates: { canonical: null },
  openGraph: { type: 'website', siteName: 'Agent Field Trip' },
};

export default function NoEncontrada() {
  return (
    <div className="contenedor pt-16">
      <p className="t-etiqueta mb-4">404</p>
      <h1 className="text-[56px] md:text-[96px]"><Bi en="This hallway leads nowhere." es="Este pasillo no lleva a ningún lado." /></h1>
      <Bi as="p" className="lectura mt-5 text-[20px]" en="The room may have closed, or the address has a typo. The rooms open today are a good place to start again." es="Quizá la sala ya cerró o la dirección tiene un error. Las salas abiertas hoy son un buen lugar para volver a empezar." />
      <p className="mt-8 flex flex-wrap gap-4">
        <Link href="/rooms" className="boton boton-tinta"><Bi en="Rooms open today" es="Salas abiertas hoy" /></Link>
        <a href="/llms.txt" className="boton">/llms.txt</a>
      </p>
    </div>
  );
}
