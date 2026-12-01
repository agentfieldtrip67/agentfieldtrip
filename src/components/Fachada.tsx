import type { IdZona } from '@/lib/parque';

/**
 * Fachadas de cartón de cada edificio del parque. Las usan la maqueta (`ParqueMaqueta`) y la portada de cada zona.
 * Sin estado ni efectos: sirve en componentes de servidor y de cliente.
 */
// ───────────────────────────── fachadas de cartón ─────────────────────────────
// Coordenadas locales: (0,0) es el pie del recorte; hacia arriba es negativo.
export const T = '#1c1b1a', PAPEL = '#f4efe4', ROSA = '#ff48b0', AZUL = '#0078bf', AMARILLO = '#ffe800';
const corte = { fill: PAPEL, stroke: T, strokeWidth: 2.5, strokeLinejoin: 'round' as const };
const tinta = (c: string) => ({ fill: c, style: { mixBlendMode: 'multiply' as const } });

/** `sinTexto`: sin las estrellas de texto del cine (la imagen para compartir no tiene ese glifo). */
export function Fachada({ id, color, sinTexto = false }: { id: IdZona; color: string; sinTexto?: boolean }) {
  switch (id) {
    case 'taquilla':
      return (
        <g>
          <rect x={-32} y={-58} width={64} height={58} rx={3} {...corte} />
          <rect x={-28} y={-54} width={56} height={50} {...tinta(color)} />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M${-35 + i * 10},-58 l5,-12 l5,12z`} fill={i % 2 ? ROSA : PAPEL} stroke={T} strokeWidth={1.5} />)}
          <rect x={-16} y={-44} width={32} height={20} fill={PAPEL} stroke={T} strokeWidth={2} />
          <rect x={-4} y={-22} width={8} height={22} fill={T} />
          <line x1={28} y1={-70} x2={28} y2={-100} stroke={T} strokeWidth={2.5} />
          <path d="M28,-100 l22,6 l-22,6z" {...tinta(ROSA)} stroke={T} strokeWidth={1.5} />
        </g>
      );
    case 'galeria':
      return (
        <g>
          <path d="M-58,0 V-62 H58 V0 Z M-62,-62 L0,-98 L62,-62 Z" {...corte} />
          <path d="M-56,-64 L0,-94 L56,-64 Z" {...tinta(color)} transform="translate(2 2)" opacity={0.6} />
          <path d="M-56,-64 L0,-94 L56,-64 Z" {...tinta(AZUL)} opacity={0.45} />
          <rect x={-58} y={-62} width={116} height={8} {...tinta(color)} />
          {[-42, -18, 6, 30].map((x) => <rect key={x} x={x} y={-54} width={12} height={46} {...tinta(color)} stroke={T} strokeWidth={1} />)}
          <rect x={-60} y={-8} width={120} height={8} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          <circle cx={0} cy={-76} r={5} fill={AMARILLO} stroke={T} strokeWidth={1.5} />
        </g>
      );
    case 'observatorio':
      return (
        <g>
          <path d="M-42,0 V-46 A42,42 0 0 1 42,-46 V0 Z" {...corte} />
          <rect x={-38} y={-44} width={76} height={42} {...tinta(color)} />
          <path d="M-38,-46 A38,38 0 0 1 38,-46 Z" {...tinta(color)} opacity={0.55} />
          <path d="M-38,-46 A38,38 0 0 1 38,-46 Z" {...tinta(ROSA)} opacity={0.3} transform="translate(2 2)" />
          <path d="M-5,-84 L5,-84 L5,-48 L-5,-48 Z" fill={T} />
          <line x1={0} y1={-70} x2={34} y2={-104} stroke={T} strokeWidth={6} strokeLinecap="round" />
          {[-24, 0, 24].map((x) => <circle key={x} cx={x} cy={-22} r={6} fill={PAPEL} stroke={T} strokeWidth={1.5} />)}
          <path d="M44,-112 l3,7 l7,1 l-5,5 l1,7 l-6,-4 l-6,4 l1,-7 l-5,-5 l7,-1z" fill={AMARILLO} stroke={T} strokeWidth={1.2} />
        </g>
      );
    case 'cine':
      return (
        <g>
          <path d="M-48,0 V-84 H48 V0 Z M28,-84 V-124 H48 V-84 Z" {...corte} />
          <rect x={-44} y={-80} width={88} height={78} {...tinta(color)} />
          <rect x={-52} y={-66} width={104} height={18} fill={AMARILLO} stroke={T} strokeWidth={2} />
          {Array.from({ length: 11 }, (_, i) => <circle key={i} cx={-46 + i * 9.2} cy={-57} r={2.4} fill={PAPEL} stroke={T} strokeWidth={0.8} />)}
          <rect x={30} y={-122} width={16} height={38} {...tinta(ROSA)} stroke={T} strokeWidth={1.5} />
          {!sinTexto && ['★', '★', '★'].map((s, i) => <text key={i} x={38} y={-110 + i * 11} fontSize={10} textAnchor="middle" fill={PAPEL}>{s}</text>)}
          <rect x={-14} y={-34} width={28} height={34} fill={T} />
          <circle cx={-30} cy={-24} r={9} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          <circle cx={-30} cy={-24} r={3} fill={T} />
        </g>
      );
    case 'biblioteca':
      return (
        <g>
          <path d="M-40,0 V-104 L0,-126 L40,-104 V0 Z" {...corte} />
          <rect x={-36} y={-102} width={72} height={100} {...tinta(color)} />
          {[-88, -64, -40].map((y, r) => (
            <g key={y}>
              {Array.from({ length: 8 }, (_, i) => (
                <rect key={i} x={-30 + i * 7.6} y={y + (i % 3) * 2} width={6} height={18 - (i % 3) * 2} fill={[ROSA, AMARILLO, PAPEL, AZUL][(i + r) % 4]} stroke={T} strokeWidth={0.8} />
              ))}
            </g>
          ))}
          <circle cx={0} cy={-110} r={6} fill={AMARILLO} stroke={T} strokeWidth={1.5} />
          <rect x={-9} y={-20} width={18} height={20} fill={T} />
        </g>
      );
    case 'puerto':
      return (
        <g>
          <path d="M-14,0 L-9,-96 H9 L14,0 Z" {...corte} />
          {[0, 1, 2, 3].map((i) => <path key={i} d={`M${-13.4 + i * 1.3},${-12 - i * 22} L${-12.6 + i * 1.3},${-24 - i * 22} H${12.6 - i * 1.3} L${13.4 - i * 1.3},${-12 - i * 22} Z`} {...tinta(color)} />)}
          <rect x={-12} y={-112} width={24} height={16} fill={AMARILLO} stroke={T} strokeWidth={2} />
          <path d="M-14,-112 L0,-124 L14,-112 Z" fill={ROSA} stroke={T} strokeWidth={1.5} />
          <path d="M12,-104 L60,-118 L60,-90 Z" fill={AMARILLO} opacity={0.35} />
          <rect x={16} y={-6} width={44} height={6} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          <path d="M26,-8 h28 l-5,-8 h-18 z" {...tinta(color)} stroke={T} strokeWidth={1.2} />
          <line x1={40} y1={-16} x2={40} y2={-34} stroke={T} strokeWidth={1.5} />
          <path d="M40,-34 l12,10 h-12z" fill={PAPEL} stroke={T} strokeWidth={1} />
        </g>
      );
    case 'quiosco':
      return (
        <g>
          <path d="M-30,0 V-60 Q0,-86 30,-60 V0 Z" {...corte} />
          <rect x={-26} y={-58} width={52} height={56} {...tinta(color)} />
          <path d="M-28,-60 Q0,-82 28,-60 Z" {...tinta(color)} opacity={0.6} />
          <rect x={-18} y={-50} width={36} height={22} fill={T} />
          {[0, 1, 2].map((i) => <rect key={i} x={-14} y={-46 + i * 6} width={[26, 18, 22][i]} height={2.5} fill={AMARILLO} />)}
          <line x1={0} y1={-74} x2={0} y2={-100} stroke={T} strokeWidth={2} />
          {[8, 15, 22].map((r) => <path key={r} d={`M${-r},${-100 - r * 0.2} Q0,${-100 - r * 1.1} ${r},${-100 - r * 0.2}`} fill="none" stroke={ROSA} strokeWidth={2} />)}
          <rect x={-8} y={-22} width={16} height={22} fill={PAPEL} stroke={T} strokeWidth={1.5} />
        </g>
      );
    case 'taller':
      // Taller de techo de sierra, con engrane en el techo y mesa de trabajo en la puerta.
      return (
        <g>
          <path d="M-50,0 V-60 L-50,-84 L-24,-60 L-24,-84 L2,-60 L2,-84 L28,-60 L28,-84 L50,-64 V0 Z" {...corte} />
          <path d="M-46,-58 H46 V-2 H-46 Z" {...tinta(color)} />
          {[-50, -24, 2, 28].map((x) => <path key={x} d={`M${x + 1.5},-62 V-80 L${x + 21},-62 Z`} {...tinta(AZUL)} opacity={0.45} />)}
          <rect x={-38} y={-48} width={46} height={24} fill={PAPEL} stroke={T} strokeWidth={2} />
          {[-27, -15, -3].map((x) => <line key={x} x1={x} y1={-48} x2={x} y2={-24} stroke={T} strokeWidth={1.2} />)}
          <rect x={18} y={-34} width={18} height={34} fill={T} />
          <g transform="translate(38 -98)">
            <circle r={12} fill={AMARILLO} stroke={T} strokeWidth={2} />
            {Array.from({ length: 8 }, (_, i) => <rect key={i} x={-3} y={-17} width={6} height={7} fill={AMARILLO} stroke={T} strokeWidth={1.4} transform={`rotate(${i * 45})`} />)}
            <circle r={4} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          </g>
          <rect x={-46} y={-14} width={34} height={5} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          <line x1={-42} y1={-9} x2={-42} y2={0} stroke={T} strokeWidth={2} />
          <line x1={-16} y1={-9} x2={-16} y2={0} stroke={T} strokeWidth={2} />
          <rect x={-38} y={-22} width={10} height={8} {...tinta(ROSA)} stroke={T} strokeWidth={1} transform="rotate(-8 -33 -18)" />
        </g>
      );
    case 'bodega':
      // Bodega de dos aguas con cortina enrollable y cajas apiladas al lado.
      return (
        <g>
          <path d="M-54,0 V-58 L-6,-90 L42,-58 V0 Z" {...corte} />
          <path d="M-50,-56 L-6,-85 L38,-56 V-2 H-50 Z" {...tinta(color)} />
          <rect x={-30} y={-44} width={48} height={44} fill={PAPEL} stroke={T} strokeWidth={2} />
          {[0, 1, 2, 3, 4, 5].map((i) => <line key={i} x1={-30} y1={-38 + i * 7} x2={18} y2={-38 + i * 7} stroke={T} strokeWidth={1} />)}
          <circle cx={-6} cy={-66} r={6} fill={AMARILLO} stroke={T} strokeWidth={1.5} />
          {[[44, -14, AMARILLO], [62, -14, PAPEL], [53, -30, ROSA]].map(([x, y, c], i) => (
            <g key={i}>
              <rect x={x as number} y={y as number} width={16} height={14} fill={c as string} stroke={T} strokeWidth={1.5} />
              <line x1={x as number} y1={(y as number) + 7} x2={(x as number) + 16} y2={(y as number) + 7} stroke={T} strokeWidth={0.8} />
            </g>
          ))}
        </g>
      );
    case 'tienda':
      return (
        <g>
          <rect x={-42} y={-64} width={84} height={64} rx={3} {...corte} />
          <rect x={-38} y={-60} width={76} height={56} {...tinta(color)} />
          {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${-44 + i * 11},-64 h11 v10 a5.5,5.5 0 0 1 -11,0z`} fill={i % 2 ? PAPEL : AMARILLO} stroke={T} strokeWidth={1.3} />)}
          <rect x={-30} y={-40} width={36} height={26} fill={PAPEL} stroke={T} strokeWidth={1.5} />
          {[[-26, -36, -6], [-14, -34, 5], [-4, -37, -4]].map(([x, y, r], i) => (
            <rect key={i} x={x} y={y} width={10} height={14} fill={[ROSA, AZUL, AMARILLO][i]} stroke={T} strokeWidth={0.8} transform={`rotate(${r} ${x + 5} ${y + 7})`} />
          ))}
          <rect x={14} y={-30} width={16} height={30} fill={T} />
        </g>
      );
  }
}
