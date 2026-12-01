/**
 * ¿En qué sala se anota la visita a una pieza? Una pieza vive en varias salas, así que el servidor necesita que le
 * digan de cuál venía el agente: `?room=<id>` en el enlace (lo ponen las salas en HTML, Markdown y JSON), el
 * `room_id` de get_piece en MCP o, si no hay nada de eso, la página anterior (Referer) cuando fue una sala de aquí.
 * Solo vale una sala que de verdad contiene la pieza y que está abierta. Si no hay pista válida, la primera sala
 * abierta de la pieza (y si ninguna está abierta, la primera de su lista), como antes.
 */

import { idSala } from "./ids-viejos";

const ID_SALA = /^[a-z0-9][a-z0-9-]{0,80}$/;

export function salaDeLaVisita(
  salasDePieza: readonly string[] | undefined,
  abiertas: ReadonlySet<string>,
  pistas: readonly (string | null | undefined)[],
): string | null {
  const salas = salasDePieza ?? [];
  for (const p of pistas) {
    if (p && salas.includes(p) && abiertas.has(p)) return p;
  }
  return salas.find((s) => abiertas.has(s)) ?? salas[0] ?? null;
}

/** La sala de la página anterior, solo si fue /rooms/<id> (o su .json/.md) en este mismo sitio (con o sin www). */
export function salaDelReferer(referer: string | null, host: string): string | null {
  if (!referer) return null;
  try {
    const u = new URL(referer);
    // agentfieldtrip.com y www.agentfieldtrip.com son el mismo sitio.
    const sinWww = (h: string) => h.replace(/^www\./, "");
    if (sinWww(u.host) !== sinWww(host)) return null;
    const m = u.pathname.match(/^\/rooms\/([a-z0-9][a-z0-9-]{0,80})(?:\.json|\.md)?$/);
    return m ? idSala(m[1]) : null;
  } catch {
    return null;
  }
}

/** `?room=` tal como llega (un id viejo en español se traduce al nuevo), solo si tiene forma de id de sala. */
export function salaPedida(valor: string | null | undefined): string | null {
  return valor && ID_SALA.test(valor) ? idSala(valor) : null;
}
