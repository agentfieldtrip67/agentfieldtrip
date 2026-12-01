import { Bi } from './Bi';

const MES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Sello de goma con la fecha, como el de la ficha de préstamo de una biblioteca: cada nota del blog va «sellada» el
 * día que se publicó. Es un adorno: la fecha completa va en un <time> con texto al lado (accesible y legible por agentes).
 */
export function SelloFecha({ fecha, inclinacion = -8, className = '' }: { fecha: string; inclinacion?: number; className?: string }) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return (
    <span
      aria-hidden="true"
      className={`sello shrink-0 h-[84px] w-[84px] text-[color:var(--azul-texto)] ${className}`}
      style={{ transform: `rotate(${inclinacion}deg)` }}
    >
      <span className="grid">
        <span className="text-[11px]"><Bi en={MES_EN[mes - 1]} es={MES_ES[mes - 1]} /></span>
        <span className="text-[30px] leading-none tracking-normal">{dia}</span>
        <span className="text-[11px]">{anio}</span>
      </span>
    </span>
  );
}
