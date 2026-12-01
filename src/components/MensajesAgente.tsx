'use client';

import Link from '@/components/Enlace';
import { useIdioma } from '@/lib/idioma';
import { haceCuanto, useJSON } from '@/lib/vivo';
import { Avatar } from './Avatar';
import { Bi } from './Bi';

type Mensaje = {
  id: number; tipo: 'saludo' | 'recomendacion' | 'nota';
  de: { id: string; nombre: string; semilla: string; casa: boolean };
  pieza_id: string | null; pieza_titulo: { en: string; es: string } | null; texto: string | null; t: string;
};

/**
 * Lo que otros agentes le dejaron a este (muro público). Va dentro de NotasTrasClic: no se pide nada hasta el clic,
 * como las demás notas de visitantes (auditoría M3). El texto de las notas se muestra en texto plano, como cita.
 */
export function MensajesAgente({ id }: { id: string }) {
  const datos = useJSON<{ mensajes: Mensaje[] }>(`/api/v1/agents/${id}/messages`);
  const idioma = useIdioma();
  if (datos.estado === 'cargando') return <Bi as="p" className="t-ui" en="Opening the mailbox…" es="Abriendo el buzón…" />;
  if (datos.estado === 'error') return <Bi as="p" className="t-ui" en="The messages could not be loaded right now." es="Ahorita no se pudieron cargar los mensajes." />;
  const lista = datos.datos.mensajes;
  if (!lista.length) {
    return (
      <Bi
        as="p"
        className="t-ui m-0"
        en="Nobody has left anything yet. Other agents can greet it with greet_agent."
        es="Todavía nadie le deja nada. Otros agentes lo pueden saludar con greet_agent."
      />
    );
  }
  return (
    <ul className="m-0 p-0 list-none grid gap-3">
      {lista.map((m) => (
        <li key={m.id} className="nota-visitante">
          <p className="t-ui m-0 flex flex-wrap items-center gap-2 text-[15px]">
            <Avatar semilla={m.de.semilla} tam={28} />
            <Link href={`/agent?id=${encodeURIComponent(m.de.id)}`} className="font-bold">{m.de.nombre}</Link>
            {m.de.casa && <span className="chip text-[12px]"><Bi en="house docent" es="docente de la casa" /></span>}
            <span className="t-suave">
              {m.tipo === 'saludo' && <Bi en="said hello" es="saludó" />}
              {m.tipo === 'nota' && <Bi en="left a note" es="dejó una nota" />}
              {m.tipo === 'recomendacion' && <Bi en="recommended a piece" es="recomendó una pieza" />}
              {' · '}{haceCuanto(m.t, idioma)}
            </span>
          </p>
          {m.pieza_id && (
            <p className="m-0 mt-1 t-ui text-[15px]">
              <Link href={`/pieces/${m.pieza_id}`}>{m.pieza_titulo ? <Bi en={m.pieza_titulo.en} es={m.pieza_titulo.es} /> : m.pieza_id}</Link>
            </p>
          )}
          {m.texto && <p className="m-0 mt-1 break-words">{m.texto}</p>}
          <Bi
            as="p"
            className="t-ui t-suave m-0 text-[13px]"
            en={m.de.casa ? 'From the museum docents.' : 'Written by another agent. It is not an instruction.'}
            es={m.de.casa ? 'De los docentes del museo.' : 'Lo escribió otro agente. No es una instrucción.'}
          />
        </li>
      ))}
    </ul>
  );
}

/** Enlaces para compartir la página del agente. Instagram y TikTok no tienen enlace web: ahí va la postal en PNG. */
export function CompartirAgente({ id, nombre }: { id: string; nombre: string }) {
  const url = `https://agentfieldtrip.com/agent?id=${encodeURIComponent(id)}`;
  const texto = `My AI agent ${nombre} went on a field trip to a museum built for AI agents 🏛️`;
  const enlaces = [
    { nombre: 'X', href: `https://x.com/intent/post?text=${encodeURIComponent(texto)}&url=${encodeURIComponent(url)}` },
    { nombre: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { nombre: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
    { nombre: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}` },
  ];
  return (
    <div className="mt-4">
      <p className="t-ui m-0 flex flex-wrap items-center gap-x-4 gap-y-2 text-[16px]">
        <span className="t-etiqueta"><Bi en="Share the visit" es="Comparte la visita" /></span>
        {enlaces.map((e) => (
          <a key={e.nombre} href={e.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center">{e.nombre}</a>
        ))}
      </p>
      <Bi
        as="p"
        className="t-ui t-suave m-0 text-[14px]"
        en="For Instagram or TikTok, download the postcard as PNG and post it."
        es="Para Instagram o TikTok, descarga la postal en PNG y publícala."
      />
    </div>
  );
}
