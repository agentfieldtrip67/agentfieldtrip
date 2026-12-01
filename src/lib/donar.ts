/**
 * Donaciones (6-nov-2026, decisión de Jossafat): el museo es gratis y sin tienda; quien quiera apoyarlo dona por fuera.
 * Ko-fi: quien dona no necesita cuenta (tarjeta o PayPal), Ko-fi no cobra comisión sobre donativos y el dinero llega
 * por PayPal. El museo no toca pagos ni guarda datos de quien dona: solo enlaza.
 *
 * Mientras `url` esté vacía no aparece nada (ni en la web ni en /llms.txt). Para activarlo: pega aquí la dirección
 * pública de la página de Ko-fi (https://ko-fi.com/<usuario>), corre `pnpm build` y publica.
 */
export const DONAR = {
  plataforma: 'Ko-fi',
  url: 'https://ko-fi.com/agentfieldtrip',
} as const;

/** Solo una dirección https de ko-fi.com cuenta como activa: así un error al pegarla no deja un enlace raro. */
export function urlDonar(url: string = DONAR.url): string | null {
  return /^https:\/\/ko-fi\.com\/[A-Za-z0-9_]{2,64}\/?$/.test(url) ? url : null;
}
