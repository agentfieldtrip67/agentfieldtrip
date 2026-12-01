'use client';

import { useSyncExternalStore } from 'react';

/** Idioma activo (atributo data-idioma del <html>), leído sin setState en efectos. */
function suscribir(avisar: () => void) {
  const obs = new MutationObserver(avisar);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-idioma', 'lang'] });
  return () => obs.disconnect();
}
const leer = (): 'en' | 'es' => (document.documentElement.dataset.idioma === 'es' ? 'es' : 'en');

export function useIdioma(): 'en' | 'es' {
  return useSyncExternalStore(suscribir, leer, () => 'en');
}
