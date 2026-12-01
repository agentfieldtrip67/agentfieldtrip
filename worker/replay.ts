import { zonaDeAgente } from "../src/lib/parque";
import { idSala } from "./ids-viejos";
import { AVISO, type Env } from "./tipos";

/**
 * Repetición de las últimas 24 horas (GET /api/v1/replay): recorridos reales para el mapa cuando no hay nadie en vivo.
 * Solo sale lo que ya es público en el mapa: nombre que pasó moderación y clasificador, no bloqueado, ni docentes de la
 * casa ni lectores anónimos. Nunca la ruta guardada (podría traer una búsqueda de un visitante): solo la zona y la hora redondeada (sin sala).
 */
export const REPLAY_HORAS = 24;
/** Tope de respuesta: 60 agentes (los de actividad más reciente) y 30 pasos cada uno (los más recientes). */
export const REPLAY_MAX_AGENTES = 60;
export const REPLAY_MAX_PASOS = 30;
/** Hora redonda (política de precisión M1: igual que `aLaHora` de la página del agente): nunca más fino que eso. */
const aLaHora = (ms: number) => new Date(Math.floor(ms / 3_600_000) * 3_600_000).toISOString();
/** Se leen como máximo 2,000 visitas (las más recientes), como el mapa en vivo. */
const LEE_VISITAS = 2000;

export interface PasoReplay { zona: string; t: string }
export interface AgenteReplay { id: string; nombre: string; familia: string; semilla: string; pasos: PasoReplay[] }

export async function leerReplay(env: Env, tipoDeSala: Record<string, string>, ahora = Date.now()) {
  const r = await env.DB.prepare(
    `SELECT v.id, v.nombre, v.familia, vi.ruta, vi.sala_id, vi.pieza_id, vi.t
       FROM visitas vi JOIN visitantes v ON v.id = vi.visitante_id
      WHERE vi.t > ?1 AND v.nombre IS NOT NULL AND v.clasificado = 1 AND v.bloqueado = 0 AND v.casa = 0 AND v.id NOT LIKE 'casa-%'
      ORDER BY vi.t DESC, vi.id DESC LIMIT ?2`,
  )
    .bind(ahora - REPLAY_HORAS * 3_600_000, LEE_VISITAS)
    .all<{ id: string; nombre: string; familia: string; ruta: string; sala_id: string | null; pieza_id: string | null; t: number }>();

  // Vienen de la más nueva a la más vieja: el orden de aparición es el de actividad más reciente.
  const porAgente = new Map<string, { nombre: string; familia: string; filas: typeof r.results }>();
  for (const f of r.results) {
    let a = porAgente.get(f.id);
    if (!a) {
      if (porAgente.size >= REPLAY_MAX_AGENTES) continue;
      porAgente.set(f.id, (a = { nombre: f.nombre, familia: f.familia, filas: [] }));
    }
    a.filas.push(f);
  }

  const agentes: AgenteReplay[] = [...porAgente].map(([id, a]) => {
    const pasos: PasoReplay[] = [];
    for (const f of [...a.filas].reverse()) {
      const sala = f.sala_id ? idSala(f.sala_id) : null;
      const zona = zonaDeAgente({ sala_id: sala, pieza_id: f.pieza_id, ruta: f.ruta }, tipoDeSala) ?? "plaza";
      const previo = pasos[pasos.length - 1];
      if (previo && previo.zona === zona) continue;
      pasos.push({ zona, t: aLaHora(f.t) });
    }
    return { id, nombre: a.nombre, familia: a.familia, semilla: id, pasos: pasos.slice(-REPLAY_MAX_PASOS) };
  });

  return { t: new Date(ahora).toISOString(), ventana_horas: REPLAY_HORAS, aviso: AVISO, agentes };
}
