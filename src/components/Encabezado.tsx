import Link from '@/components/Enlace';
import { Bi } from './Bi';
import { Idioma } from './Idioma';

const enlaces = [
  { href: '/rooms', en: 'Rooms', es: 'Salas' },
  { href: '/map', en: 'Park map', es: 'Mapa del parque' },
  { href: '/guestbook', en: 'Guestbook', es: 'Libro de visitas' },
  { href: '/styles', en: 'Styles', es: 'Estilos' },
  { href: '/tech', en: 'Tech', es: 'Tech' },
  { href: '/blog', en: 'Blog', es: 'Blog' },
  { href: '/for-agents', en: 'For agents', es: 'Para agentes' },
];

export function Encabezado() {
  return (
    <header className="contenedor flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-4 pb-3">
      <Link href="/" className="group flex items-center gap-3 no-underline text-[color:var(--tinta)]">
        <Marca />
        <span className="t-titulo text-[20px] leading-none tracking-tight">
          Agent
          <br />
          Field Trip
        </span>
      </Link>
      <nav aria-label="Main" className="order-3 w-full md:order-2 md:w-auto">
        <ul className="flex flex-wrap items-center gap-x-0 sm:gap-x-1 gap-y-1 p-0 m-0 list-none -ml-2 sm:ml-0">
          {enlaces.map((e) => (
            <li key={e.href}>
              <Link href={e.href} className="t-ui inline-flex min-h-[44px] items-center px-2 sm:px-3 font-semibold text-[15px] sm:text-[16px] text-[color:var(--tinta)] no-underline hover:underline">
                <Bi en={e.en} es={e.es} />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="order-2 md:order-3">
        <Idioma />
      </div>
    </header>
  );
}

/** Talón de boleto con dos tintas desfasadas: la marca. */
function Marca() {
  return (
    <svg width="46" height="34" viewBox="0 0 46 34" aria-hidden="true" className="transition-transform duration-200 group-hover:-rotate-6">
      <path d="M2 2h42v10a5 5 0 0 0 0 10v10H2V22a5 5 0 0 0 0-10z" fill="#ff48b0" transform="translate(2 2)" style={{ mixBlendMode: 'multiply' }} />
      <path d="M2 2h42v10a5 5 0 0 0 0 10v10H2V22a5 5 0 0 0 0-10z" fill="#0078bf" style={{ mixBlendMode: 'multiply' }} />
      <path d="M31 4v26" stroke="#f4efe4" strokeWidth="2" strokeDasharray="3 3" />
      <circle cx="17" cy="15" r="4" fill="#f4efe4" />
      <circle cx="17.8" cy="15.6" r="1.8" fill="#1c1b1a" />
      <circle cx="11" cy="16" r="3" fill="#f4efe4" />
      <circle cx="11.6" cy="16.5" r="1.4" fill="#1c1b1a" />
    </svg>
  );
}
