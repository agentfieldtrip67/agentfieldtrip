import Link from '@/components/Enlace';
import type { SalaIndice } from '@/lib/datos';
import { fechaBonita } from '@/lib/datos';
import { srcsetCartel } from '@/lib/cartel';
import { Bi } from './Bi';

const TIPO: Record<string, { en: string; es: string }> = {
  tematica: { en: 'Theme', es: 'Tema' },
  visual: { en: 'Visual', es: 'Visual' },
  poetica: { en: 'Poetic', es: 'Poética' },
  ciencia: { en: 'Science', es: 'Ciencia' },
  historia: { en: 'History', es: 'Historia' },
  juego: { en: 'Game', es: 'Juego' },
};

/**
 * Texto alternativo del cartel. Dice qué es la imagen sin repetir el título de la sala, que ya se lee dentro del mismo
 * enlace. Los carteles son la imagen abstracta hecha con IA de cada boleto, nunca una obra (lo dice /legal/ai).
 */
const ALT_CARTEL = 'Room poster: abstract image made with AI';

/** Una sala como boleto de entrada: cartel, número, título y fechas, con muescas a los lados. */
export function BoletoSala({ s, grande = false, prioridad = false }: { s: SalaIndice; grande?: boolean; prioridad?: boolean }) {
  const tipo = TIPO[s.tipo] ?? TIPO.tematica;
  return (
    <Link
      href={`/rooms/${s.id}`}
      className={`boleto group block no-underline text-[color:var(--tinta)] transition-transform duration-200 hover:-translate-y-1 hover:-rotate-[0.6deg] ${grande ? 'md:grid md:grid-cols-[1.1fr_1fr]' : ''}`}
    >
      {s.cartel && (
        <div className={`overflow-hidden bg-[color:var(--papel)] ${grande ? 'aspect-square md:aspect-auto md:h-full' : 'aspect-[4/3]'}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={s.cartel}
            srcSet={srcsetCartel(s.cartel)}
            sizes={grande ? '(min-width: 768px) 620px, calc(100vw - 32px)' : '(min-width: 1024px) 400px, (min-width: 640px) 50vw, calc(100vw - 32px)'}
            alt={ALT_CARTEL}
            width={900}
            height={900}
            loading={prioridad ? 'eager' : 'lazy'}
            decoding="async"
            className="imagen-pieza h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>
      )}
      <div className={`flex flex-col gap-3 ${grande ? 'p-6 md:p-8' : 'p-4 px-6'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="t-etiqueta">
            <Bi en="Room" es="Sala" /> {String(s.orden + 1).padStart(3, '0')}
          </span>
          <span className="chip"><Bi en={tipo.en} es={tipo.es} /></span>
        </div>
        <h3 className={grande ? 'text-[40px] md:text-[56px]' : 'text-[24px]'}>
          <Bi en={s.titulo.en} es={s.titulo.es} />
        </h3>
        {grande && <Bi as="p" className="m-0 text-[19px] lectura" en={s.premisa.en} es={s.premisa.es} />}
        <div className="perforado mt-auto pt-3 flex flex-wrap items-center justify-between gap-2 t-ui text-[14px]">
          <span>
            <Bi en={`${s.n} pieces`} es={`${s.n} piezas`} />
          </span>
          <span className="t-suave">
            <Bi en={`until ${fechaBonita(s.cierra, 'en')}`} es={`hasta el ${fechaBonita(s.cierra, 'es')}`} />
          </span>
        </div>
      </div>
    </Link>
  );
}
