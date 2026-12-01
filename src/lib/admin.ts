'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Acceso al panel de administración. La llave vive SOLO en sessionStorage (se borra al cerrar la pestaña):
 * nunca en la URL, nunca en localStorage, nunca en cookies. Si el navegador no deja usar sessionStorage,
 * se guarda en memoria mientras la página siga abierta.
 */
const CLAVE = 'museo-admin-llave';
let enMemoria = '';
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function leerLlave(): string {
  try {
    return window.sessionStorage.getItem(CLAVE) ?? enMemoria;
  } catch {
    return enMemoria;
  }
}

export function guardarLlave(llave: string) {
  enMemoria = llave;
  try {
    window.sessionStorage.setItem(CLAVE, llave);
  } catch {
    /* sin sessionStorage: queda en memoria */
  }
  avisar();
}

export function borrarLlave() {
  enMemoria = '';
  try {
    window.sessionStorage.removeItem(CLAVE);
  } catch {
    /* nada que borrar */
  }
  avisar();
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

/** La llave guardada ('' si no hay), leída sin setState en efectos. */
export function useLlaveAdmin(): string {
  return useSyncExternalStore(suscribir, leerLlave, () => '');
}

export type FalloAdmin = 'llave' | 'desactivado' | 'red' | 'otro';
export type RespuestaAdmin<T> = { ok: true; datos: T } | { ok: false; fallo: FalloAdmin; status: number };

/** Llama a /api/v1/admin/<ruta> en el mismo origen con la llave en la cabecera Authorization. */
export async function pedirAdmin<T>(llave: string, ruta: string, metodo: 'GET' | 'POST' = 'GET'): Promise<RespuestaAdmin<T>> {
  // Una cabecera solo admite caracteres visibles: si no, la llave no puede ser buena.
  if (!/^[\x21-\x7e]+$/.test(llave)) return { ok: false, fallo: 'llave', status: 401 };
  let r: Response;
  try {
    r = await fetch(`/api/v1/admin/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${llave}`, Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
    });
  } catch {
    return { ok: false, fallo: 'red', status: 0 };
  }
  if (r.status === 401 || r.status === 403) return { ok: false, fallo: 'llave', status: r.status };
  if (r.status === 503) return { ok: false, fallo: 'desactivado', status: r.status };
  if (!r.ok) return { ok: false, fallo: 'otro', status: r.status };
  try {
    return { ok: true, datos: (await r.json()) as T };
  } catch {
    return { ok: false, fallo: 'otro', status: r.status };
  }
}

export type CargaAdmin<T> = { estado: 'cargando' } | { estado: 'listo'; datos: T } | { estado: 'fallo'; fallo: FalloAdmin };

/** GET de admin con la llave dada; `recargar()` vuelve a pedirlo (por ejemplo tras publicar o borrar). */
export function useAdminGet<T>(llave: string, ruta: string): { carga: CargaAdmin<T>; recargar: () => void } {
  const [carga, setCarga] = useState<CargaAdmin<T>>({ estado: 'cargando' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let vivo = true;
    pedirAdmin<T>(llave, ruta).then((r) => {
      if (vivo) setCarga(r.ok ? { estado: 'listo', datos: r.datos } : { estado: 'fallo', fallo: r.fallo });
    });
    return () => {
      vivo = false;
    };
  }, [llave, ruta, version]);
  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  return { carga, recargar };
}
