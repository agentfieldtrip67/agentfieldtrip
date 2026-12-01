/**
 * Enlace de licencia con https. Internet Archive entrega las licencias de Creative Commons con http:// (las 219 películas
 * de /cinema el 22-nov-2026) y creativecommons.org responde lo mismo por https (la versión http redirige a la https),
 * así que se sube al pintar el enlace, sin tocar los datos. Solo cambia creativecommons.org (con o sin www) cuando no
 * trae puerto; cualquier otra dirección sale como viene.
 *
 * La forma vieja `/licenses/publicdomain/zero/1.0/` (3 películas, con la ficha «CC0-1.0») redirige a la certificación de
 * dominio público que CC ya retiró, no a CC0 (comprobado el 22-nov-2026): se apunta a la escritura de CC0.
 */
export function licenciaHttps(url: string | null | undefined): string {
  const u = (url ?? '').trim();
  return u
    .replace(/^http:\/\/((?:www\.)?creativecommons\.org)(?=[/?#]|$)/i, 'https://$1')
    .replace(/^(https:\/\/(?:www\.)?creativecommons\.org)\/licenses\/publicdomain\/zero\/1\.0(?=[/?#]|$)/i, '$1/publicdomain/zero/1.0');
}
