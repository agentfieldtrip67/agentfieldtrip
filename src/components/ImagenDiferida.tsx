'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Imagen de un acervo externo que solo se pide cuando está a ~300 px de la pantalla.
 * `loading="lazy"` no basta: Chrome pide de una vez todo lo que esté a menos de 1,250–2,500 px, y en una sala eso
 * eran dos fotos de 400–570 KB compitiendo con el cartel (el elemento más grande al abrir).
 * Sin JavaScript (lectores, agentes) queda la etiqueta <img> normal dentro de <noscript>.
 */
export function ImagenDiferida({ src, alt, className, ancho, alto }: { src: string; alt: string; className?: string; ancho: number; alto: number }) {
  const caja = useRef<HTMLSpanElement>(null);
  const [ver, setVer] = useState(false);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      const id = requestAnimationFrame(() => setVer(true));
      return () => cancelAnimationFrame(id);
    }
    const obs = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setVer(true); obs.disconnect(); } }, { rootMargin: '300px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <span ref={caja} className="block">
      {ver ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={ancho} height={alto} decoding="async" referrerPolicy="no-referrer" className={className} />
      ) : (
        <>
          <span role="img" aria-label={alt} className={`block ${className ?? ''}`} style={{ aspectRatio: `${ancho} / ${alto}` }} />
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={alt} width={ancho} height={alto} loading="lazy" referrerPolicy="no-referrer" className={className} />
          </noscript>
        </>
      )}
    </span>
  );
}
