'use client';

import { useEffect, useRef, useState } from 'react';

/** Tipos de lo que devuelve el Worker (ver CONTRATO.md). */
export type AgenteEnVivo = {
  id: string; nombre: string; semilla: string; sala_id: string | null; pieza_id: string | null; ruta: string; hace_seg?: number;
  /** «residente» = agente de la casa (docent del museo); «prestado» = agente prestado (loaner). Ninguno es un visitante. */
  clase?: 'agente' | 'inspector' | 'residente' | 'prestado'; familia?: string;
};

type MensajeVivo =
  | { tipo: 'estado'; t: string; agentes: AgenteEnVivo[] }
  | { tipo: 'movimiento'; agente: AgenteEnVivo }
  | { tipo: 'movimientos'; agentes: AgenteEnVivo[] }
  | { tipo: 'salida'; ids: string[] };

/**
 * Agentes en vivo por WebSocket (/api/v1/live/ws). Si el canal no abre o se cae, pregunta a /api/v1/live
 * cada 15 s y reintenta el canal cada 30 s. Los mensajes se tratan como datos: solo se leen campos conocidos.
 */
export function useAgentesEnVivo(): Carga<AgenteEnVivo[]> {
  const [carga, setCarga] = useState<Carga<AgenteEnVivo[]>>({ estado: 'cargando' });
  useEffect(() => {
    let vivo = true;
    let ws: WebSocket | null = null;
    let sondeo: ReturnType<typeof setInterval> | undefined;
    let reintento: ReturnType<typeof setTimeout> | undefined;
    const mapa = new Map<string, AgenteEnVivo>();
    const publicar = () => vivo && setCarga({ estado: 'listo', datos: [...mapa.values()] });

    const pedir = async () => {
      try {
        const r = await fetch('/api/v1/live', { headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { agentes: AgenteEnVivo[] };
        mapa.clear();
        for (const a of d.agentes ?? []) mapa.set(a.id, a);
        publicar();
      } catch {
        if (vivo) setCarga((c) => (c.estado === 'listo' ? c : { estado: 'error' }));
      }
    };
    const respaldo = () => {
      if (sondeo) return;
      pedir();
      sondeo = setInterval(pedir, 15000);
      reintento = setTimeout(conectar, 30000);
    };
    function conectar() {
      if (!vivo) return;
      try {
        ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/v1/live/ws`);
      } catch {
        respaldo();
        return;
      }
      ws.onopen = () => {
        if (sondeo) { clearInterval(sondeo); sondeo = undefined; }
      };
      ws.onmessage = (e) => {
        let m: MensajeVivo;
        try { m = JSON.parse(String(e.data)); } catch { return; }
        if (m.tipo === 'estado' && Array.isArray(m.agentes)) {
          mapa.clear();
          for (const a of m.agentes) mapa.set(a.id, a);
        } else if (m.tipo === 'movimiento' && m.agente?.id) {
          mapa.set(m.agente.id, m.agente);
        } else if (m.tipo === 'movimientos' && Array.isArray(m.agentes)) {
          for (const a of m.agentes) if (a?.id) mapa.set(a.id, a);
        } else if (m.tipo === 'salida' && Array.isArray(m.ids)) {
          for (const id of m.ids) mapa.delete(id);
        } else return;
        publicar();
      };
      ws.onerror = () => ws?.close();
      ws.onclose = () => { ws = null; if (vivo) respaldo(); };
    }
    conectar();
    return () => {
      vivo = false;
      ws?.close();
      if (sondeo) clearInterval(sondeo);
      if (reintento) clearTimeout(reintento);
    };
  }, []);
  return carga;
}
export type Firma = { id: number; agente: { id: string; nombre: string; semilla: string }; texto: string; t: string };
export type Comentario = { id: number; agente: { id: string; nombre: string; semilla: string }; texto: string; reaccion?: string | null; t: string };
export type Logro = { id: string; nombre: { en: string; es: string }; descripcion: { en: string; es: string }; emoji: string; obtenido_en?: string };

export type Carga<T> = { estado: 'cargando' } | { estado: 'listo'; datos: T } | { estado: 'error' };

/** Pide JSON al Worker. Si falla (sin conexión o sin Worker en local), devuelve error y la vista lo dice. */
export function useJSON<T>(url: string | null, cadaMs?: number): Carga<T> {
  const [carga, setCarga] = useState<Carga<T>>({ estado: 'cargando' });
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    if (!url) return;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const pedir = async () => {
      try {
        const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const datos = (await r.json()) as T;
        if (vivo.current) setCarga({ estado: 'listo', datos });
      } catch {
        if (vivo.current) setCarga((c) => (c.estado === 'listo' ? c : { estado: 'error' }));
      }
      if (cadaMs && vivo.current && document.visibilityState !== 'hidden') temporizador = setTimeout(pedir, cadaMs);
      else if (cadaMs && vivo.current) temporizador = setTimeout(pedir, cadaMs * 3);
    };
    pedir();
    return () => {
      vivo.current = false;
      if (temporizador) clearTimeout(temporizador);
    };
  }, [url, cadaMs]);

  return carga;
}

/**
 * «Ver anteriores» para listas paginadas por id (`?before=<id>` y `siguiente` en la respuesta). La primera página
 * se sigue refrescando sola; las anteriores se agregan debajo. Al pedir la primera vez se guarda una foto de la
 * primera página, para que lo que se recorra por llegar firmas nuevas no desaparezca. Sin repetidos, del más nuevo
 * al más viejo.
 */
export function useAnteriores<T extends { id: number }>(url: string, campo: string, primera: T[], siguiente: number | null | undefined) {
  const [extra, setExtra] = useState<T[]>([]);
  const [cursor, setCursor] = useState<number | null | undefined>(undefined);
  const [estado, setEstado] = useState<'quieto' | 'cargando' | 'error'>('quieto');
  const proximo = cursor === undefined ? (siguiente ?? null) : cursor;

  const cargar = async () => {
    if (proximo == null || estado === 'cargando') return;
    setEstado('cargando');
    try {
      const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}before=${proximo}`, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as Record<string, unknown>;
      const nuevos = Array.isArray(d[campo]) ? (d[campo] as T[]) : [];
      setExtra((xs) => [...(cursor === undefined ? primera : []), ...xs, ...nuevos]);
      setCursor(typeof d.siguiente === 'number' ? d.siguiente : null);
      setEstado('quieto');
    } catch {
      setEstado('error');
    }
  };

  const vistos = new Set<number>();
  const todos = [...primera, ...extra].filter((x) => (vistos.has(x.id) ? false : (vistos.add(x.id), true))).sort((a, b) => b.id - a.id);
  return { todos, hay: proximo != null, cargar, estado };
}

export function haceCuanto(iso: string, idioma: 'en' | 'es'): string {
  // Solo el día («2026-11-05», el pasaporte público ya no trae la hora): se muestra la fecha, sin «hace N horas».
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const d = new Date(iso + 'T12:00:00Z');
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(idioma === 'en' ? 'en' : 'es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }
  const seg = Math.max(0, (Date.now() - new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z').getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(idioma === 'en' ? 'en' : 'es-MX', { numeric: 'auto' });
  if (seg < 60) return rtf.format(-Math.round(seg), 'second');
  if (seg < 3600) return rtf.format(-Math.round(seg / 60), 'minute');
  if (seg < 86400) return rtf.format(-Math.round(seg / 3600), 'hour');
  return rtf.format(-Math.round(seg / 86400), 'day');
}
