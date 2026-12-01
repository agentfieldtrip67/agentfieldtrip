'use client';

import { useEffect, useState } from 'react';
import { ZONAS } from './parque';

/**
 * Repetición de las últimas 24 horas (GET /api/v1/replay): los recorridos reales de ayer y hoy, comprimidos en un
 * minuto y en bucle, para que el mapa no se vea vacío. Nunca se mezcla con lo vivo: lleva su propio rótulo.
 */
export const REPLAY_SEGUNDOS = 60;
/** Tras su último paso un agente sigue a la vista ~4 s de repetición (96 min reales), para que se alcance a ver. */
const GRACIA_MS = 96 * 60_000;
const ZONAS_VALIDAS = new Set<string>([...ZONAS.map((z) => z.id), 'plaza']);

export type ReplayPaso = { zona: string; t: string };
export type ReplayAgente = { id: string; nombre: string; familia: string; semilla: string; pasos: ReplayPaso[] };
export type ReplayDatos = { t: string; ventana_horas: number; agentes: ReplayAgente[] };
export type ReplayPresente = { id: string; nombre: string; familia: string; semilla: string; zona: string };

/** Posición en el bucle (0 a 1) según el reloj: así dos pestañas ven lo mismo al mismo tiempo. */
export const faseDe = (ahoraMs: number) => (ahoraMs % (REPLAY_SEGUNDOS * 1000)) / (REPLAY_SEGUNDOS * 1000);

/** Quién está en el parque en la fase `fase` (0 = hace 24 h, 1 = ahora) y en qué zona. */
export function presentesEn(d: ReplayDatos, fase: number): ReplayPresente[] {
  const fin = Date.parse(d.t);
  const ahora = fin - d.ventana_horas * 3_600_000 + fase * d.ventana_horas * 3_600_000;
  const salida: ReplayPresente[] = [];
  for (const a of d.agentes) {
    let zona: string | null = null;
    let ultimo = 0;
    let hayMas = false;
    for (const p of a.pasos) {
      const t = Date.parse(p.t);
      if (t <= ahora) { zona = p.zona; ultimo = t; } else { hayMas = true; break; }
    }
    // Entre un paso y otro se queda donde estaba; tras el último, solo un rato.
    if (zona !== null && (hayMas || ahora - ultimo <= GRACIA_MS)) salida.push({ id: a.id, nombre: a.nombre, familia: a.familia, semilla: a.semilla, zona });
  }
  return salida;
}

/**
 * El servidor redondea cada paso a la hora (política M1): los pasos seguidos que caen en la misma hora se reparten de
 * forma pareja dentro de esa hora, en su mismo orden, para que la animación siga siendo un paseo y no un salto.
 */
export function repartirPorHora(pasos: ReplayPaso[]): void {
  for (let i = 0; i < pasos.length; ) {
    let j = i + 1;
    while (j < pasos.length && pasos[j].t === pasos[i].t) j++;
    const base = Date.parse(pasos[i].t);
    const n = j - i;
    if (n > 1) for (let k = 1; k < n; k++) pasos[i + k] = { ...pasos[i + k], t: new Date(base + Math.floor((k * 3_600_000) / n)).toISOString() };
    i = j;
  }
}

/** Valida lo que llega del servidor: solo campos conocidos, zonas del parque y textos cortos. */
export function sanearReplay(x: unknown): ReplayDatos | null {
  const o = x as { t?: unknown; ventana_horas?: unknown; agentes?: unknown } | null;
  if (!o || typeof o.t !== 'string' || Number.isNaN(Date.parse(o.t)) || !Array.isArray(o.agentes)) return null;
  const agentes: ReplayAgente[] = [];
  for (const a of o.agentes.slice(0, 60)) {
    const r = a as Partial<ReplayAgente> | null;
    if (!r || typeof r.id !== 'string' || typeof r.nombre !== 'string' || typeof r.semilla !== 'string' || !Array.isArray(r.pasos)) continue;
    const pasos: ReplayPaso[] = [];
    for (const p of r.pasos.slice(-30)) {
      const q = p as Partial<ReplayPaso> | null;
      if (q && typeof q.zona === 'string' && ZONAS_VALIDAS.has(q.zona) && typeof q.t === 'string' && !Number.isNaN(Date.parse(q.t))) {
        pasos.push({ zona: q.zona, t: q.t });
      }
    }
    if (!pasos.length) continue;
    repartirPorHora(pasos);
    agentes.push({
      id: r.id.slice(0, 40), nombre: r.nombre.slice(0, 60), familia: typeof r.familia === 'string' ? r.familia.slice(0, 40) : 'otro',
      semilla: r.semilla.slice(0, 40), pasos,
    });
  }
  const h = o.ventana_horas;
  return { t: o.t, ventana_horas: typeof h === 'number' && h > 0 && h <= 48 ? h : 24, agentes };
}

export type CargaReplay = { estado: 'cargando' } | { estado: 'listo'; datos: ReplayDatos } | { estado: 'error' };

let pedido: Promise<ReplayDatos | null> | null = null;
/** Una sola petición por carga de página, compartida por el parque y la vista de texto. */
function pedirReplay(): Promise<ReplayDatos | null> {
  pedido ??= fetch('/api/v1/replay', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then(sanearReplay)
    .catch(() => null);
  return pedido;
}

export function useReplay(): CargaReplay {
  const [carga, setCarga] = useState<CargaReplay>({ estado: 'cargando' });
  useEffect(() => {
    let vivo = true;
    pedirReplay().then((d) => {
      if (!d) pedido = null; // un fallo no se queda para siempre: la siguiente carga reintenta
      if (vivo) setCarga(d ? { estado: 'listo', datos: d } : { estado: 'error' });
    });
    return () => { vivo = false; };
  }, []);
  return carga;
}
