import { abiertasEn, type Sala, type Textos } from "./salas";
import type { CtxTour } from "./tours";
import type { Env } from "./tipos";
import respuestasJson from "../contenido/export/respuestas.json";

/** Respuestas de los retos: { pieza_id: [resp del reto 1, reto 2, ...] }. Solo vive en el Worker. */
export const RESPUESTAS = respuestasJson as unknown as Record<string, string[]>;

/** Fila del índice `data/piezas.json`. */
export interface PiezaIdx {
  id: string;
  titulo: Textos;
  autor?: string;
  fecha?: string;
  fuente?: string;
  imagen_url?: string;
  etiquetas?: string[] | { en?: string[]; es?: string[] };
  salas?: string[];
}

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { t: number; v: unknown }>();

/** Lee contenido público por el binding ASSETS (sirve los JSON que exporta la vitrina). Con caché corto por isolate. */
export class Contenido {
  constructor(private env: Pick<Env, "ASSETS">) {}

  async json<T>(ruta: string): Promise<T | null> {
    const hit = cache.get(ruta);
    if (hit && Date.now() - hit.t < TTL_MS) return hit.v as T | null;
    let v: unknown = null;
    try {
      const r = await this.env.ASSETS.fetch(new Request("https://assets.local" + ruta));
      if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) v = await r.json();
    } catch {
      v = null;
    }
    // Un fallo no se guarda: así se reintenta enseguida.
    if (v !== null) cache.set(ruta, { t: Date.now(), v });
    return v as T | null;
  }

  async salas(): Promise<Sala[]> {
    return (await this.json<Sala[]>("/data/salas.json")) ?? [];
  }

  async piezas(): Promise<PiezaIdx[]> {
    return (await this.json<PiezaIdx[]>("/data/piezas.json")) ?? [];
  }

  async mapaPiezas(): Promise<Map<string, PiezaIdx>> {
    return new Map((await this.piezas()).map((p) => [p.id, p]));
  }

  /** Ids de pieza del recorrido de una sala, en orden. */
  async recorrido(salaId: string): Promise<string[]> {
    const j = await this.json<{ recorrido?: { id: string }[] }>(`/rooms/${salaId}.json`);
    return j?.recorrido?.map((x) => x.id) ?? [];
  }

  /** Contexto para armar itinerarios de un día. */
  async ctxTour(fecha: string): Promise<CtxTour> {
    const [salas, piezas] = await Promise.all([this.salas(), this.mapaPiezas()]);
    const abiertas = abiertasEn(salas, fecha);
    const recorridos = new Map<string, string[]>();
    await Promise.all(abiertas.map(async (s) => recorridos.set(s.id, await this.recorrido(s.id))));
    return { abiertas, recorridos, piezas, conRetos: new Set(Object.keys(RESPUESTAS)) };
  }
}

export const etiquetasDe = (p: PiezaIdx): string[] =>
  Array.isArray(p.etiquetas) ? p.etiquetas : [...(p.etiquetas?.en ?? []), ...(p.etiquetas?.es ?? [])];

/** Solo para pruebas: vacía el caché. */
export const vaciarCache = () => cache.clear();
