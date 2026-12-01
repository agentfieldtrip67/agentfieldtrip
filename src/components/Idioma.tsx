'use client';

import { useIdioma } from '@/lib/idioma';

/** Botón EN/ES. Cambia el atributo data-idioma del <html> y lo recuerda en este navegador. */
export function Idioma() {
  const idioma = useIdioma();

  function cambiar() {
    const nuevo = idioma === 'en' ? 'es' : 'en';
    if (nuevo === 'es') document.documentElement.dataset.idioma = 'es';
    else delete document.documentElement.dataset.idioma;
    document.documentElement.lang = nuevo;
    try {
      localStorage.setItem('idioma', nuevo);
    } catch {
      /* sin almacenamiento: solo dura esta visita */
    }
  }

  return (
    <button type="button" onClick={cambiar} className="chip min-h-[44px] min-w-[44px] justify-center cursor-pointer">
      <span className={idioma === 'en' ? 'font-extrabold' : 't-suave'}>EN</span>
      <span aria-hidden="true">/</span>
      <span className={idioma === 'es' ? 'font-extrabold' : 't-suave'}>ES</span>
      <span className="sr-only">{idioma === 'en' ? ' — ver en español' : ' — view in English'}</span>
    </button>
  );
}
