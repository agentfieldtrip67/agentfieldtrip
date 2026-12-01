import { Bi } from '@/components/Bi';
import { Copiar } from '@/components/Copiar';

/**
 * Bloque de código con botón de copiar (páginas de desarrolladores). Copiar ya pinta el código: antes iba además un
 * <pre> propio y cada bloque salía dos veces (revisión visual del 6-nov).
 */
export function Bloque({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  return (
    <div className="boleto mt-3 p-4">
      <Copiar texto={texto} etiqueta={etiqueta} />
    </div>
  );
}

/** Sección con título bilingüe y ancla (páginas de desarrolladores). */
export function Seccion({ id, en, es, children }: { id: string; en: string; es: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-14 scroll-mt-24">
      <h2 className="text-[30px] md:text-[40px] mb-3"><Bi en={en} es={es} /></h2>
      <div className="lectura text-[18px] leading-[1.55]">{children}</div>
    </section>
  );
}
