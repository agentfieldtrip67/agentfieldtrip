import type { AnchorHTMLAttributes } from 'react';

/**
 * Enlace normal (<a>), sin el enrutador de cliente de Next.
 * El sitio es estático y de miles de páginas: así no se generan ni se piden los archivos .txt de navegación,
 * Cloudflare sirve menos archivos y los agentes ven enlaces simples.
 */
export default function Enlace({ href, ...resto }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...resto} />;
}
