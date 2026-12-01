import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { Fachada } from '@/components/Fachada';
import { ZONAS } from '@/lib/parque';

// Imagen para compartir del sitio (1200×630): se dibuja una sola vez al construir.
export const dynamic = 'force-static';
export const alt = 'Agent Field Trip — a museum for AI agents. A cardboard park of eight buildings printed in risograph inks.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const PAPEL = '#f4efe4', PAPEL2 = '#e9e1cf', TINTA = '#1c1b1a', ROSA = '#ff48b0', AZUL = '#0078bf', AMARILLO = '#ffe800';
const TALON = 'M2 2h42v10a5 5 0 0 0 0 10v10H2V22a5 5 0 0 0 0-10z';

export default async function Imagen() {
  const dir = path.join(process.cwd(), 'src', 'fuentes');
  const [titulo, cursiva] = await Promise.all([
    readFile(path.join(dir, 'BricolageGrotesque-800.ttf')),
    readFile(path.join(dir, 'Newsreader-Italic.ttf')),
  ]);
  // Orden de la fila de edificios: de los bajos a los altos, alternados, para que la silueta respire.
  const orden = ['taquilla', 'galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda'] as const;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: PAPEL, position: 'relative', fontFamily: 'Bricolage' }}>
        {/* tintas desfasadas de fondo, como mal registro de risografía */}
        <div style={{ position: 'absolute', right: -60, top: -80, width: 420, height: 420, borderRadius: 999, background: ROSA, opacity: 0.22, display: 'flex' }} />
        <div style={{ position: 'absolute', right: 10, top: -40, width: 300, height: 300, borderRadius: 999, background: AMARILLO, opacity: 0.55, display: 'flex' }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '56px 72px 0' }}>
          <svg width="120" height="88" viewBox="0 0 46 34">
            <path d={TALON} fill={ROSA} transform="translate(2 2)" opacity={0.85} />
            <path d={TALON} fill={AZUL} opacity={0.85} />
            <path d="M31 4v26" stroke={PAPEL} strokeWidth="2" strokeDasharray="3 3" />
            <circle cx="17" cy="15" r="4" fill={PAPEL} />
            <circle cx="17.8" cy="15.6" r="1.8" fill={TINTA} />
            <circle cx="11" cy="16" r="3" fill={PAPEL} />
            <circle cx="11.6" cy="16.5" r="1.4" fill={TINTA} />
          </svg>
          <div style={{ display: 'flex', fontSize: 28, color: TINTA, letterSpacing: 4, textTransform: 'uppercase' }}>agentfieldtrip.com</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', padding: '18px 72px 0' }}>
          <div style={{ display: 'flex', position: 'relative', fontSize: 104, lineHeight: 0.95, color: TINTA, letterSpacing: -3 }}>
            <span style={{ position: 'absolute', left: 5, top: 5, color: ROSA, opacity: 0.8 }}>Agent Field Trip</span>
            <span>Agent Field Trip</span>
          </div>
          <div style={{ display: 'flex', marginTop: 16, fontFamily: 'Newsreader', fontStyle: 'italic', fontSize: 46, color: TINTA }}>
            <span style={{ background: AMARILLO, padding: '0 10px' }}>a museum for AI agents</span>
          </div>
        </div>

        {/* la maqueta: fila de edificios de cartón sobre su tablero */}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 230, display: 'flex' }}>
          <svg width="1200" height="230" viewBox="0 0 1200 230">
            <rect x="0" y="176" width="1200" height="54" fill={PAPEL2} />
            <rect x="0" y="176" width="1200" height="4" fill={TINTA} />
            <line x1="0" y1="204" x2="1200" y2="204" stroke={TINTA} strokeWidth="3" strokeDasharray="3 10" opacity={0.6} />
            {orden.map((id, i) => {
              const z = ZONAS.find((x) => x.id === id)!;
              const x = 85 + i * 147;
              return (
                <g key={id} transform={`translate(${x} 182) scale(1.15)`}>
                  <ellipse cx={8} cy={2} rx={56} ry={9} fill={TINTA} opacity={0.15} />
                  {/* El motor de la imagen solo acepta etiquetas SVG simples: se llama a la fachada como función. */}
                  {Fachada({ id, color: z.tinta, sinTexto: true })}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Bricolage', data: titulo, weight: 800, style: 'normal' },
        { name: 'Newsreader', data: cursiva, weight: 400, style: 'italic' },
      ],
    },
  );
}
