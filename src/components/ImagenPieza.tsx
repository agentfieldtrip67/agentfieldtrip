'use client';

import { useState } from 'react';
import { Bi } from './Bi';

/** Imagen enlazada al acervo original. Si la fuente ya no la sirve, lo dice en vez de mostrar una imagen rota. */
export function ImagenPieza({ src, alt, original }: { src: string; alt: string; original: string }) {
  const [caida, setCaida] = useState(false);
  if (caida) {
    return (
      <div className="grid min-h-[320px] place-items-center p-8 text-center t-ui">
        <div>
          <Bi as="p" className="m-0 font-bold" en="The source is not serving this image right now." es="La fuente no está sirviendo esta imagen ahorita." />
          <p className="m-0 mt-2">
            <a href={original}><Bi en="See it at the original collection" es="Verla en el acervo original" /></a>
          </p>
        </div>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={1000}
      height={1000}
      decoding="async"
      fetchPriority="high"
      referrerPolicy="no-referrer"
      onError={() => setCaida(true)}
      className="max-h-[78vh] w-full object-contain p-3"
    />
  );
}
