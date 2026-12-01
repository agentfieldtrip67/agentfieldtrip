'use client';

import { useState, type FormEvent } from 'react';

import Link from '@/components/Enlace';
import { borrarLlave, guardarLlave, useLlaveAdmin, type FalloAdmin } from '@/lib/admin';
import { Bi } from './Bi';
import { PanelModeracion } from './PanelModeracion';
import { PanelPulso } from './PanelPulso';
import { PanelVisitas } from './PanelVisitas';

/** Mensaje claro para cada fallo de la API de administración. */
export function AvisoFallo({ fallo, onOtraLlave }: { fallo: FalloAdmin; onOtraLlave: () => void }) {
  const textos = {
    llave: {
      en: 'That key was not accepted. Check it and try again.',
      es: 'Esa llave no se aceptó. Revísala e inténtalo otra vez.',
    },
    desactivado: {
      en: 'Admin is switched off on this server: no admin key has been set up there.',
      es: 'La administración está apagada en este servidor: allá no se ha puesto ninguna llave de admin.',
    },
    red: {
      en: "Can't reach the museum. Check your connection and try again.",
      es: 'No se puede llegar al museo. Revisa tu conexión e inténtalo otra vez.',
    },
    otro: {
      en: 'Something went wrong on the server. Try again in a moment.',
      es: 'Algo falló en el servidor. Inténtalo en un momento.',
    },
  }[fallo];
  return (
    <div role="alert" className="border-2 border-[color:var(--tinta)] bg-[color:var(--papel-2)] p-4 shadow-[var(--sombra-rosa)]">
      <Bi as="p" className="t-ui m-0 font-bold" en={textos.en} es={textos.es} />
      {fallo === 'llave' ? (
        <button type="button" className="boton mt-3" onClick={onOtraLlave}>
          <Bi en="Enter a different key" es="Poner otra llave" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Puerta del panel: pide la llave de admin (campo de contraseña), la guarda solo en sessionStorage
 * y abre el panel pedido con la llave y la función para salir. (Recibe el nombre del panel, no una función:
 * desde una página de servidor no se pueden pasar funciones a un componente de cliente.)
 */
export function AccesoAdmin({ panel }: { panel: 'moderacion' | 'visitas' | 'pulso' }) {
  const llave = useLlaveAdmin();
  const [borrador, setBorrador] = useState('');

  const entrar = (e: FormEvent) => {
    e.preventDefault();
    const v = borrador.trim();
    if (!v) return;
    guardarLlave(v);
    setBorrador('');
  };

  if (!llave) {
    // Sin `name` en el campo y con method="post": si alguien envía antes de que cargue React, la llave nunca viaja en la URL.
    return (
      <form onSubmit={entrar} method="post" className="boleto p-6 px-8 max-w-[560px]" autoComplete="off">
        <Bi as="p" className="t-titulo text-[24px] m-0 mb-2" en="Admin key" es="Llave de administración" />
        <Bi
          as="p"
          className="m-0 mb-4"
          en="Type the key to open the panel. It stays in this tab only and is erased when you close it or press “Sign out”."
          es="Escribe la llave para abrir el panel. Se queda solo en esta pestaña y se borra al cerrarla o al pulsar «Salir»."
        />
        <label htmlFor="llave-admin" className="t-etiqueta block mb-1">
          <Bi en="Key" es="Llave" />
        </label>
        <input
          id="llave-admin"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={borrador}
          onChange={(e) => setBorrador(e.target.value)}
          className="w-full min-h-[44px] border-2 border-[color:var(--tinta)] bg-[color:var(--papel)] px-3 text-[16px] mb-4"
        />
        <button type="submit" className="boton boton-tinta">
          <Bi en="Open the panel" es="Abrir el panel" />
        </button>
      </form>
    );
  }

  return (
    <div>
      <nav aria-label="Admin" className="flex flex-wrap items-center gap-3 mb-8 t-ui">
        <Link href="/admin/pulso" className="chip min-h-[44px] px-4 text-[15px]" aria-current={panel === 'pulso' ? 'page' : undefined}><Bi en="Pulse" es="Pulso" /></Link>
        <Link href="/admin" className="chip min-h-[44px] px-4 text-[15px]" aria-current={panel === 'moderacion' ? 'page' : undefined}><Bi en="Moderation" es="Moderación" /></Link>
        <Link href="/admin/visitas" className="chip min-h-[44px] px-4 text-[15px]" aria-current={panel === 'visitas' ? 'page' : undefined}><Bi en="Visits" es="Visitas" /></Link>
        <button type="button" className="boton ml-auto" onClick={borrarLlave}>
          <Bi en="Sign out" es="Salir" />
        </button>
      </nav>
      {panel === 'moderacion' ? (
        <PanelModeracion llave={llave} salir={borrarLlave} />
      ) : panel === 'pulso' ? (
        <PanelPulso llave={llave} salir={borrarLlave} />
      ) : (
        <PanelVisitas llave={llave} salir={borrarLlave} />
      )}
    </div>
  );
}
