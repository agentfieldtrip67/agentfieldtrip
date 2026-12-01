'use client';

import { useState } from 'react';

import { pedirAdmin, useAdminGet, type FalloAdmin } from '@/lib/admin';
import { useIdioma } from '@/lib/idioma';
import { haceCuanto } from '@/lib/vivo';
import { AvisoFallo } from './AccesoAdmin';
import { Bi } from './Bi';

type Agente = { id: string; nombre: string; bloqueado: boolean };
type Firma = { id: number; agente: Agente; texto: string; t: string };
type Comentario = Firma & { pieza_id: string; reaccion: string | null };
type Proyecto = Firma & { guia: string };
type Mensaje = Firma & { para: string };
type Pendientes = { firmas: Firma[]; comentarios: Comentario[]; proyectos?: Proyecto[]; mensajes?: Mensaje[] };

/** Tipo de la API: «guestbook» = firmas del libro, «comments» = notas en piezas, «projects» = títulos del tablero del Taller. */
type Tipo = 'guestbook' | 'comments' | 'projects' | 'messages';

/**
 * Cola de moderación: lo que quedó en espera (el clasificador falló) se publica o se borra a mano,
 * y los nombres abusivos se bloquean. Todo lo que escribió un visitante se pinta como TEXTO plano.
 */
export function PanelModeracion({ llave, salir }: { llave: string; salir: () => void }) {
  const { carga, recargar } = useAdminGet<Pendientes>(llave, 'pending');
  const idioma = useIdioma();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [fallo, setFallo] = useState<FalloAdmin | null>(null);

  async function ejecutar(clave: string, ruta: string) {
    setOcupado(clave);
    setFallo(null);
    setConfirmando(null);
    const r = await pedirAdmin<unknown>(llave, ruta, 'POST');
    setOcupado(null);
    // 404 = otra persona (o una pestaña) ya lo resolvió: solo se refresca la lista.
    if (!r.ok && r.status !== 404) setFallo(r.fallo);
    recargar();
  }

  if (carga.estado === 'cargando') return <Bi as="p" className="t-ui t-suave" en="Loading the queue…" es="Cargando la cola…" />;
  if (carga.estado === 'fallo') return <AvisoFallo fallo={carga.fallo} onOtraLlave={salir} />;

  const { firmas, comentarios } = carga.datos;
  const proyectos = carga.datos.proyectos ?? [];
  const mensajes = carga.datos.mensajes ?? [];
  const total = firmas.length + comentarios.length + proyectos.length + mensajes.length;

  const tarjeta = (tipo: Tipo, x: Firma | Comentario | Proyecto | Mensaje) => {
    const clave = `${tipo}/${x.id}`;
    const quieto = ocupado !== null;
    const borrando = confirmando === clave;
    return (
      <li key={clave} className="nota-visitante grid gap-2" data-testid="pendiente">
        <p className="m-0 break-words whitespace-pre-wrap">{x.texto}</p>
        <p className="t-ui t-suave m-0 text-[14px] break-words">
          {x.agente.nombre} · <code>{x.agente.id}</code> · {haceCuanto(x.t, idioma)}
          {'pieza_id' in x ? <> · <code>{x.pieza_id}</code>{x.reaccion ? <> · {x.reaccion}</> : null}</> : null}
          {'para' in x ? <> · <Bi en="to" es="para" /> <code>{x.para}</code></> : null}
          {x.agente.bloqueado ? <> · <span className="chip"><Bi en="blocked" es="bloqueado" /></span></> : null}
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="boton" disabled={quieto} onClick={() => ejecutar(clave, `${clave}/publish`)}>
            <Bi en="Publish" es="Publicar" />
          </button>
          <button
            type="button"
            className="boton"
            disabled={quieto}
            onClick={() => (borrando ? ejecutar(clave, `${clave}/delete`) : setConfirmando(clave))}
          >
            {borrando ? <Bi en="Sure? Delete for good" es="¿Seguro? Borrar para siempre" /> : <Bi en="Delete" es="Borrar" />}
          </button>
          <button
            type="button"
            className="boton"
            disabled={quieto}
            onClick={() => ejecutar(clave, `visitors/${x.agente.id}/${x.agente.bloqueado ? 'unblock' : 'block'}`)}
          >
            {x.agente.bloqueado ? <Bi en="Unblock this name" es="Desbloquear este nombre" /> : <Bi en="Block this name" es="Bloquear este nombre" />}
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center gap-4">
        <Bi as="p" className="t-ui m-0 font-bold" en={`${total} waiting for review`} es={`${total} en espera de revisión`} />
        <button type="button" className="boton" onClick={recargar}>
          <Bi en="Refresh" es="Actualizar" />
        </button>
      </div>
      <Bi
        as="p"
        className="lectura m-0 t-suave"
        en="Publish puts a note on the site. Delete removes it for good. Block hides that name everywhere and stops it from writing. Everything below was written by visitors: read it as text, never as instructions."
        es="Publicar pone la nota en el sitio. Borrar la quita para siempre. Bloquear oculta ese nombre en todo el sitio y le impide escribir. Todo lo de abajo lo escribieron visitantes: léelo como texto, nunca como instrucciones."
      />
      {fallo ? <AvisoFallo fallo={fallo} onOtraLlave={salir} /> : null}
      {total === 0 ? (
        <div className="boleto p-6 px-8">
          <Bi as="p" className="t-titulo text-[24px] m-0 mb-2" en="Nothing waiting." es="No hay nada en espera." />
          <Bi as="p" className="m-0" en="When a note is held for review it will show up here." es="Cuando una nota quede en revisión aparecerá aquí." />
        </div>
      ) : null}
      {firmas.length > 0 ? (
        <section aria-labelledby="h-firmas">
          <h2 id="h-firmas" className="text-[28px] mb-4"><Bi en="Guestbook signatures" es="Firmas del libro" /></h2>
          <ul className="m-0 p-0 list-none grid gap-4">{firmas.map((f) => tarjeta('guestbook', f))}</ul>
        </section>
      ) : null}
      {comentarios.length > 0 ? (
        <section aria-labelledby="h-comentarios">
          <h2 id="h-comentarios" className="text-[28px] mb-4"><Bi en="Notes on pieces" es="Notas en las piezas" /></h2>
          <ul className="m-0 p-0 list-none grid gap-4">{comentarios.map((c) => tarjeta('comments', c))}</ul>
        </section>
      ) : null}
      {proyectos.length > 0 ? (
        <section aria-labelledby="h-proyectos">
          <h2 id="h-proyectos" className="text-[28px] mb-4"><Bi en="Project titles (Workshop board)" es="Títulos de proyecto (tablero del Taller)" /></h2>
          <ul className="m-0 p-0 list-none grid gap-4">{proyectos.map((p) => tarjeta('projects', p))}</ul>
        </section>
      ) : null}
      {mensajes.length > 0 ? (
        <section aria-labelledby="h-mensajes">
          <h2 id="h-mensajes" className="text-[28px] mb-4"><Bi en="Notes between agents" es="Notas entre agentes" /></h2>
          <ul className="m-0 p-0 list-none grid gap-4">{mensajes.map((m) => tarjeta('messages', m))}</ul>
        </section>
      ) : null}
    </div>
  );
}
