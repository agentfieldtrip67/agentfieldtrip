import { avatarSVG } from '@/lib/avatar';

/**
 * Avatar de un agente. El SVG sale solo de la semilla (números y emojis de una lista fija):
 * ningún texto del visitante entra al dibujo, por eso es seguro incrustarlo.
 */
export function Avatar({ semilla, tam = 56, className = '' }: { semilla: string; tam?: number; className?: string }) {
  return (
    <span
      className={`inline-block shrink-0 ${className}`}
      style={{ width: tam, height: tam }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: avatarSVG(semilla, { etiqueta: 'decorativo' }).replace('width="120" height="120"', 'width="100%" height="100%"') }}
    />
  );
}
