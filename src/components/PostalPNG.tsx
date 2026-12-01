'use client';

import { useEffect, useState } from 'react';
import { Bi } from './Bi';

/** Dibuja el SVG de la postal en un canvas al doble de tamaño y lo devuelve como PNG. Sin dependencias. */
async function postalComoPNG(svgURL: string): Promise<Blob> {
  const img = new Image();
  img.decoding = 'async';
  img.src = svgURL; // misma origen: el canvas no queda «manchado» y sí se puede exportar
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('sin canvas');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('sin PNG'))), 'image/png'));
}

type Estado = { id: string; png: Blob | null; error: boolean };

/**
 * Botones de la postal en PNG: descargar y, donde el navegador lo permite (celular), compartir.
 * El PNG se prepara al abrir la ficha: Safari de iPhone solo deja compartir si se llama justo al tocar, sin esperas.
 * El nombre del archivo usa solo el id del agente (16 hexadecimales), nunca el nombre que declaró.
 */
export function PostalPNG({ id }: { id: string }) {
  const [estado, setEstado] = useState<Estado>({ id, png: null, error: false });
  const [puedeCompartir] = useState(() => typeof navigator !== 'undefined' && typeof navigator.canShare === 'function');
  const archivo = `agent-field-trip-postcard-${id}.png`;

  useEffect(() => {
    let vivo = true;
    postalComoPNG(`/postcard/${id}.svg`).then(
      (png) => vivo && setEstado({ id, png, error: false }),
      () => vivo && setEstado({ id, png: null, error: true }),
    );
    return () => { vivo = false; };
  }, [id]);

  const png = estado.id === id ? estado.png : null;
  const fallo = estado.id === id && estado.error;

  const bajar = () => {
    if (!png) return;
    const url = URL.createObjectURL(png);
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const compartir = () => {
    if (!png) return;
    const f = new File([png], archivo, { type: 'image/png' });
    if (!navigator.canShare?.({ files: [f] })) return bajar();
    navigator.share({ files: [f], title: 'Postcard from Agent Field Trip' }).catch((e: Error) => {
      if (e.name !== 'AbortError') bajar(); // cancelar no es error; si el navegador se niega, se descarga
    });
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" className="boton boton-tinta" onClick={bajar} disabled={!png} aria-busy={!png && !fallo}>
        {png || fallo ? <Bi en="Download as PNG" es="Descargar en PNG" /> : <Bi en="Printing the PNG…" es="Imprimiendo el PNG…" />}
      </button>
      {puedeCompartir && (
        <button type="button" className="boton" onClick={compartir} disabled={!png}>
          <Bi en="Share" es="Compartir" />
        </button>
      )}
      <span role="status" className="t-ui text-[15px]">
        {fallo && <Bi en="Couldn't make the PNG. The SVG link below still works." es="No se pudo hacer el PNG. El enlace al SVG de abajo sigue sirviendo." />}
      </span>
    </div>
  );
}
