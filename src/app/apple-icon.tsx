import { ImageResponse } from 'next/og';

// Ícono para la pantalla de inicio del celular: el talón de boleto de la marca sobre papel.
export const dynamic = 'force-static';
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

const TALON = 'M2 2h42v10a5 5 0 0 0 0 10v10H2V22a5 5 0 0 0 0-10z';

export default function IconoApple() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f4efe4' }}>
        <svg width="140" height="104" viewBox="0 0 46 34">
          <path d={TALON} fill="#ff48b0" transform="translate(2 2)" opacity={0.85} />
          <path d={TALON} fill="#0078bf" opacity={0.85} />
          <path d="M31 4v26" stroke="#f4efe4" strokeWidth="2" strokeDasharray="3 3" />
          <circle cx="17" cy="15" r="4" fill="#f4efe4" />
          <circle cx="17.8" cy="15.6" r="1.8" fill="#1c1b1a" />
          <circle cx="11" cy="16" r="3" fill="#f4efe4" />
          <circle cx="11.6" cy="16.5" r="1.4" fill="#1c1b1a" />
        </svg>
      </div>
    ),
    size,
  );
}
