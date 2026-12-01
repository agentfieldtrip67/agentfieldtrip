import type { ElementType, ReactNode } from 'react';

type Props = {
  en: ReactNode;
  es: ReactNode;
  as?: ElementType;
  className?: string;
};

/**
 * Texto en los dos idiomas. Ambos van en el HTML para los agentes; el CSS muestra uno a la persona.
 * Si el español viene vacío, se usa el inglés en los dos.
 */
export function Bi({ en, es, as: Etiqueta = 'span', className = '' }: Props) {
  const esFinal = es === '' || es == null ? en : es;
  return (
    <>
      <Etiqueta lang="en" className={`bi ${className}`}>{en}</Etiqueta>
      <Etiqueta lang="es" className={`bi ${className}`}>{esFinal}</Etiqueta>
    </>
  );
}
