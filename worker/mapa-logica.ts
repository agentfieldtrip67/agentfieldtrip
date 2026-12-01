/**
 * Lógica pura del mapa en vivo (sin Durable Objects ni red), para poder probarla sola.
 * El Durable Object `MapaEnVivo` solo la envuelve con su almacenamiento y sus WebSockets.
 */

/**
 * «residente» = agente de la casa (worker/residentes.ts): se ve como «house agent» y nunca cuenta como visitante.
 * «prestado» = agente prestado a una persona sin agente (worker/prestado.ts): se ve como «loaner» y tampoco cuenta.
 */
export type ClaseAgente = "agente" | "inspector" | "residente" | "prestado";

export interface AgenteMapa {
  id: string;
  nombre: string;
  semilla: string;
  sala_id: string | null;
  pieza_id: string | null;
  ruta: string;
  clase: ClaseAgente;
  familia: string;
}

/** `t` = último movimiento; `d` = último momento en que se difundió (para limitar a un movimiento por agente cada 5 s). */
export type AgenteConTiempo = AgenteMapa & { t: number; d?: number };

/** 10 minutos sin moverse y el agente sale del mapa. */
export const INACTIVO_MS = 10 * 60_000;
/** Las salidas se difunden como máximo una vez por minuto (con la alarma del DO). */
export const PERIODO_SALIDAS_MS = 60_000;
/** Máximo de agentes que se siguen a la vez, y que se mandan en el estado. */
export const MAX_SEGUIDOS = 250;
export const MAX_ESTADO = 60;
/** Conexiones WebSocket por huella de IP y en total. */
// 20 y no 3: en oficinas y escuelas mucha gente comparte la misma IP. Quien pase el tope cae al sondeo de respaldo.
export const MAX_WS_POR_IP = 20;
export const MAX_WS_TOTAL = 500;
/** Como máximo un movimiento difundido por agente cada 5 s, y un lote de movimientos por segundo. */
export const MOVIMIENTO_POR_AGENTE_MS = 5_000;
export const LOTE_MS = 1_000;
/** Un cliente que manda más de 1 KB o más de 5 mensajes por minuto se desconecta (se ignoran de todos modos). */
export const MAX_BYTES_CLIENTE = 1024;
export const MAX_MENSAJES_CLIENTE_MINUTO = 5;
export const NOMBRE_OCULTO = "Visitor";

export interface Almacen {
  get<T>(clave: string): Promise<T | undefined>;
  put<T>(clave: string, valor: T): Promise<void>;
}

const CLAVE = "agentes";

export class EstadoMapa {
  constructor(private almacen: Almacen) {}

  private async cargar(): Promise<Record<string, AgenteConTiempo>> {
    return (await this.almacen.get<Record<string, AgenteConTiempo>>(CLAVE)) ?? {};
  }

  /**
   * Registra un movimiento. `cambio` es true si cambió de sala, de pieza o de edificio (o es nuevo). `difundir` es true si además
   * ya pasaron 5 s desde la última difusión de ese agente: así un agente nunca llena el canal. El estado se actualiza
   * siempre; solo la difusión se limita.
   */
  async mover(a: AgenteMapa, ahora: number): Promise<{ cambio: boolean; difundir: boolean }> {
    const todos = await this.cargar();
    const previo = todos[a.id];
    const cambio = !previo || previo.sala_id !== a.sala_id || previo.pieza_id !== a.pieza_id || lugarDeRuta(previo.ruta) !== lugarDeRuta(a.ruta);
    const difundir = cambio && (!previo || ahora - (previo.d ?? 0) >= MOVIMIENTO_POR_AGENTE_MS);
    todos[a.id] = { ...a, t: ahora, d: difundir ? ahora : previo?.d };
    const ids = Object.keys(todos);
    if (ids.length > MAX_SEGUIDOS) {
      // Se descartan los que llevan más tiempo quietos.
      ids.sort((x, y) => todos[x].t - todos[y].t).slice(0, ids.length - MAX_SEGUIDOS).forEach((id) => delete todos[id]);
    }
    await this.almacen.put(CLAVE, todos);
    return { cambio, difundir };
  }

  /** Reemplaza el nombre de un agente por «Visitor» (al bloquearlo). Devuelve el agente ya oculto, o null si no estaba. */
  async ocultar(id: string): Promise<AgenteMapa | null> {
    const todos = await this.cargar();
    const a = todos[id];
    if (!a) return null;
    a.nombre = NOMBRE_OCULTO;
    await this.almacen.put(CLAVE, todos);
    return { id: a.id, nombre: a.nombre, semilla: a.semilla, sala_id: a.sala_id, pieza_id: a.pieza_id, ruta: a.ruta, clase: a.clase, familia: a.familia };
  }

  /** Quienes anduvieron en los últimos 10 min, los más recientes primero, hasta 60. */
  async estado(ahora: number): Promise<(AgenteMapa & { hace_seg: number })[]> {
    const todos = await this.cargar();
    return Object.values(todos)
      .filter((a) => ahora - a.t < INACTIVO_MS)
      .sort((x, y) => y.t - x.t)
      .slice(0, MAX_ESTADO)
      .map((a) => ({
        id: a.id, nombre: a.nombre, semilla: a.semilla, sala_id: a.sala_id, pieza_id: a.pieza_id, ruta: a.ruta, clase: a.clase, familia: a.familia,
        hace_seg: Math.max(0, Math.round((ahora - a.t) / 1000)),
      }));
  }

  /** Quita a quienes pasaron 10 min sin moverse y devuelve sus ids (una sola vez cada uno). */
  async expirar(ahora: number): Promise<string[]> {
    const todos = await this.cargar();
    const salen = Object.keys(todos).filter((id) => ahora - todos[id].t >= INACTIVO_MS);
    if (!salen.length) return [];
    for (const id of salen) delete todos[id];
    await this.almacen.put(CLAVE, todos);
    return salen;
  }

  async haySeguidos(): Promise<boolean> {
    return Object.keys(await this.cargar()).length > 0;
  }
}

// ───────────────────────── Agentes e inspectores ─────────────────────────

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "otro";

/** Los lectores anónimos y los rastreadores se agrupan por familia: un solo «inspector» por familia. */
export function inspectorDe(familia: string, ruta: string, salaId: string | null, piezaId: string | null): AgenteMapa {
  const etiqueta = familia === "otro" ? "Unknown" : familia;
  return {
    id: "insp-" + slug(familia),
    nombre: `${etiqueta} inspector`,
    semilla: "familia:" + familia,
    sala_id: salaId,
    pieza_id: piezaId,
    ruta,
    clase: "inspector",
    familia,
  };
}

export function agenteNombrado(
  ident: { id: string; nombre: string | null; semilla: string; familia: string },
  ruta: string, salaId: string | null, piezaId: string | null,
): AgenteMapa {
  return {
    id: ident.id,
    nombre: ident.nombre ?? "Anonymous visitor",
    semilla: ident.semilla,
    sala_id: salaId,
    pieza_id: piezaId,
    ruta,
    clase: "agente",
    familia: ident.familia,
  };
}

/** ¿Pasó ya el periodo desde la última difusión de salidas? (para que la alarma no difunda más de una vez por minuto) */
export const toca = (ultima: number, ahora: number) => ahora - ultima >= PERIODO_SALIDAS_MS;

// ───────────────────────── Lotes y control del cliente ─────────────────────────

/**
 * Agrupa los movimientos para difundir como máximo UN lote por segundo. Si ya pasó un segundo desde el último lote,
 * el movimiento sale enseguida; si no, espera en la cola (y si el mismo agente se mueve otra vez, queda el último).
 */
export class Difusor {
  private cola = new Map<string, AgenteMapa>();
  private ultimo = 0;

  /** Devuelve el lote que hay que enviar ya, o null si el movimiento quedó en cola. */
  agregar(a: AgenteMapa, ahora: number): AgenteMapa[] | null {
    this.cola.set(a.id, a);
    return ahora - this.ultimo >= LOTE_MS ? this.vaciar(ahora) : null;
  }

  vaciar(ahora: number): AgenteMapa[] {
    const lote = [...this.cola.values()];
    this.cola.clear();
    if (lote.length) this.ultimo = ahora;
    return lote;
  }

  /** Al bloquear: si el agente espera en la cola, sale ya con el nombre oculto. */
  ocultar(id: string): void {
    const a = this.cola.get(id);
    if (a) this.cola.set(id, { ...a, nombre: NOMBRE_OCULTO });
  }

  /** Milisegundos hasta que toque enviar lo que espera, o null si no hay nada en cola. */
  proximo(ahora: number): number | null {
    return this.cola.size ? Math.max(0, this.ultimo + LOTE_MS - ahora) : null;
  }
}

export interface ControlCliente {
  n: number;
  desde: number;
}

/** Decide si hay que cerrar la conexión de un cliente por lo que manda (es solo difusión: sus mensajes se ignoran). */
export function controlarMensaje(prev: ControlCliente | null, bytes: number, ahora: number): { cerrar: boolean; estado: ControlCliente } {
  const base = prev && ahora - prev.desde < 60_000 ? prev : { n: 0, desde: ahora };
  const estado = { n: base.n + 1, desde: base.desde };
  return { cerrar: bytes > MAX_BYTES_CLIENTE || estado.n > MAX_MENSAJES_CLIENTE_MINUTO, estado };
}

/**
 * El «lugar» de una ruta para el mapa: el primer tramo (/cinema, /tech, /styles…), los dos primeros en /zones/<edificio>,
 * o la herramienta MCP entera. Pasar de un lugar a otro mueve al agente de edificio aunque no haya sala ni pieza.
 */
export function lugarDeRuta(ruta: string | null | undefined): string {
  const r = ruta ?? "";
  // «mcp:get_style/<id>»: el lugar es la herramienta, sin el recurso.
  if (!r.startsWith("/")) return r.split("/")[0];
  const partes = r.split(/[/?#]/).filter(Boolean);
  return "/" + (partes[0] === "zones" ? partes.slice(0, 2) : partes.slice(0, 1)).join("/");
}
