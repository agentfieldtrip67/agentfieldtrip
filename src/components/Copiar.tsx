'use client';

import { useState } from 'react';
import { lenguajeDe } from '@/lib/lenguaje-codigo';

/** Bloque de código con botón para copiar. El <code> dice su lenguaje (AgentReady AR-READ-05). */
export function Copiar({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [listo, setListo] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setListo(true);
      setTimeout(() => setListo(false), 1800);
    } catch {
      setListo(false);
    }
  }
  return (
    <div className="relative">
      {/* tabIndex: se puede recorrer con teclado cuando el código es más ancho que la pantalla */}
      {/* El botón vive en una franja arriba del código y ya no tapa la primera línea (revisión visual, 6-nov). Va en
          style porque el `pre` de globals.css no está en una capa y le gana a la clase de Tailwind. */}
      {/* pre-wrap: las líneas largas bajan en vez de cortarse con barra lateral; lo copiado no cambia (8-nov) */}
      <pre aria-label={etiqueta} tabIndex={0} style={{ paddingTop: 60, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><code className={`language-${lenguajeDe(texto)}`}>{texto}</code></pre>
      <button
        type="button"
        onClick={copiar}
        className="absolute right-2 top-2 chip min-h-[44px] cursor-pointer bg-[color:var(--amarillo)]"
        aria-live="polite"
      >
        {listo ? 'Copied ✓' : 'Copy'}
      </button>
    </div>
  );
}
