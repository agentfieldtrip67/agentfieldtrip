import type { ReactNode } from 'react';
import Link from '@/components/Enlace';
import { Bi } from '@/components/Bi';
import { CORREO, DOCUMENTOS, VIGENTE, VIGENTE_TEXTO } from '@/components/LegalDatos';

type Texto = { en: string; es: string };

/** Estilos de lectura para los documentos legales (sin tocar globals.css). */
export const PROSA =
  'lectura text-[18px] leading-[1.6] [&_p]:my-3 [&_ul]:my-3 [&_ul]:pl-6 [&_ul]:list-disc [&_ol]:my-3 [&_ol]:pl-6 [&_ol]:list-decimal [&_li]:my-1.5 [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-[22px] [&_code]:text-[15px]';

/** Enlace de correo, con asunto opcional ya escrito. */
export function Correo({ asunto }: { asunto?: string }) {
  const href = `mailto:${CORREO}${asunto ? `?subject=${encodeURIComponent(asunto)}` : ''}`;
  return <a href={href}>{CORREO}</a>;
}

/** Una sección con ancla. El cuerpo va con <Bi as="div"> para tener los dos idiomas. */
export function Seccion({ id, titulo, children }: { id: string; titulo: Texto; children: ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="text-[30px] md:text-[38px] mb-3">
        <Bi en={titulo.en} es={titulo.es} />
      </h2>
      <div className={PROSA}>{children}</div>
    </section>
  );
}

/** Tabla sencilla y legible en celular (se desplaza dentro de su caja, no la página). */
export function TablaLegal({ cabeza, filas, nombre }: { cabeza: ReactNode[]; filas: ReactNode[][]; nombre: string }) {
  return (
    <div
      role="region"
      aria-label={nombre}
      tabIndex={0}
      className="my-4 overflow-x-auto border-2 border-[color:var(--tinta)] rounded-[var(--radio)]"
    >
      <table className="w-full min-w-[480px] border-collapse text-[16px]">
        <thead>
          <tr className="bg-[color:var(--papel-2)]">
            {cabeza.map((c, i) => (
              <th key={i} scope="col" className="t-ui text-left align-top p-3 border-b-2 border-[color:var(--tinta)]">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className="border-t border-[color:var(--tinta-suave)]">
              {fila.map((celda, j) => (
                <td key={j} className="align-top p-3">
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Props = {
  ruta: string;
  titulo: Texto;
  resumen: Texto;
  indice: ({ id: string } & Texto)[];
  children: ReactNode;
};

/** Marco común de cada documento legal: título, vigencia, índice, cuerpo y los demás documentos. */
export function LegalDoc({ ruta, titulo, resumen, indice, children }: Props) {
  const otros = DOCUMENTOS.filter((d) => d.ruta !== ruta);
  return (
    <div className="contenedor pt-10">
      <p className="t-etiqueta mb-3">
        <Link href="/legal">Legal</Link>
      </p>
      <h1 className="text-[44px] md:text-[72px]">
        <Bi en={titulo.en} es={titulo.es} />
      </h1>
      <Bi as="p" className="lectura mt-4 text-[20px]" en={resumen.en} es={resumen.es} />
      <p className="t-suave t-ui mt-3 text-[15px]">
        <Bi en="In force since" es="Vigente desde" /> <time dateTime={VIGENTE}><Bi en={VIGENTE_TEXTO.en} es={VIGENTE_TEXTO.es} /></time>
        {' · '}
        <Bi en="Questions:" es="Dudas:" /> <Correo />
      </p>

      {indice.length > 2 && (
        <nav aria-label="Contents · Contenido" className="mt-8 boleto p-5 lectura">
          <p className="t-etiqueta mb-2"><Bi en="On this page" es="En esta página" /></p>
          <ol className="m-0 pl-5 list-decimal space-y-1 text-[16px]">
            {indice.map((s) => (
              <li key={s.id}><a href={`#${s.id}`}><Bi en={s.en} es={s.es} /></a></li>
            ))}
          </ol>
        </nav>
      )}

      {children}

      <nav aria-label="Other legal documents · Otros documentos legales" className="mt-16 border-t-2 border-[color:var(--tinta)] pt-6">
        <p className="t-etiqueta mb-3"><Bi en="Other documents" es="Otros documentos" /></p>
        <ul className="m-0 p-0 list-none flex flex-wrap gap-2">
          {otros.map((d) => (
            <li key={d.ruta} className="chip"><Link href={d.ruta}><Bi en={d.en} es={d.es} /></Link></li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
