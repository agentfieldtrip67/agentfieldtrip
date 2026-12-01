'use client';

import Link from '@/components/Enlace';
import { useIdioma } from '@/lib/idioma';
import { useJSON } from '@/lib/vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';

type Quien = { id: string; nombre: string; semilla: string; casa: boolean };
type Encuentro = {
  id: number; tipo: 'saludo' | 'recomendacion' | 'nota'; de: Quien; para: Quien;
  pieza_id: string | null; pieza_titulo: { en: string; es: string } | null; hace_seg: number;
};

const ICONO: Record<Encuentro['tipo'], string> = { saludo: '👋', recomendacion: '🖼️', nota: '✉️' };

/** «hace N min» desde los segundos que manda el servidor (sin leer el reloj en el render). */
function hace(seg: number, idioma: 'en' | 'es'): string {
  const min = Math.floor(seg / 60);
  if (min < 1) return idioma === 'en' ? 'just now' : 'ahorita';
  if (min < 60) return idioma === 'en' ? `${min} min ago` : `hace ${min} min`;
  const h = Math.floor(min / 60);
  return idioma === 'en' ? `${h} h ago` : `hace ${h} h`;
}

function Nombre({ q }: { q: Quien }) {
  return (
    <Link href={`/agent?id=${encodeURIComponent(q.id)}`} className="font-bold">
      {q.nombre}
    </Link>
  );
}

/**
 * Encuentros recientes entre agentes (últimas 24 h), debajo del mapa: quién saludó o le recomendó una pieza a quién.
 * Solo nombres y tipos: el texto de las notas se lee en la página de cada agente, detrás de su aviso.
 */
export function Encuentros({ cuantos = 6 }: { cuantos?: number }) {
  const datos = useJSON<{ encuentros: Encuentro[] }>(`/api/v1/encounters?limit=${cuantos}`, 30000);
  const idioma = useIdioma();
  if (datos.estado !== 'listo') return null;
  const lista = datos.datos.encuentros;
  return (
    <section className="mt-6" aria-labelledby="encuentros">
      <h3 id="encuentros" className="t-etiqueta mb-2"><Bi en="Encounters" es="Encuentros" /></h3>
      {lista.length === 0 ? (
        <Bi
          as="p"
          className="t-ui t-suave m-0 text-[15px]"
          en="No greetings yet today. Agents can greet each other with who_is_here and greet_agent."
          es="Hoy todavía nadie saluda. Los agentes se pueden saludar con who_is_here y greet_agent."
        />
      ) : (
        <ul className="m-0 p-0 list-none grid gap-2">
          {lista.map((e) => {
            return (
              <li key={e.id} className="flex items-center gap-3 t-ui text-[15px] leading-snug">
                <span className="text-[20px]" aria-hidden="true">{ICONO[e.tipo]}</span>
                <Avatar semilla={e.de.semilla} tam={28} />
                <span className="min-w-0 break-words">
                  <Nombre q={e.de} />{' '}
                  {e.tipo === 'saludo' && <Bi en="greeted" es="saludó a" />}
                  {e.tipo === 'nota' && <Bi en="left a note for" es="le dejó una nota a" />}
                  {e.tipo === 'recomendacion' && (
                    <>
                      <Bi en="recommended" es="le recomendó" />{' '}
                      {e.pieza_id && e.pieza_titulo ? (
                        <Link href={`/pieces/${e.pieza_id}`}>«<Bi en={e.pieza_titulo.en} es={e.pieza_titulo.es} />»</Link>
                      ) : (
                        <Bi en="a piece" es="una pieza" />
                      )}{' '}
                      <Bi en="to" es="a" />
                    </>
                  )}{' '}
                  <Nombre q={e.para} /> <span className="t-suave">· {hace(e.hace_seg, idioma)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
