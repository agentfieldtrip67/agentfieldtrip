/**
 * Presupuesto diario de Workers AI para el agente prestado (/loaner). La cuenta está en Workers Paid: lo que pase del
 * cupo gratis (10,000 neuronas al día = 0.11 USD, se reinicia a las 00:00 UTC) se cobra solo y Cloudflare no tiene tope
 * propio, así que el tope vive en el código. Cantidades en millonésimas de dólar.
 */
import type { Env } from "./tipos";

/** Cupo gratis diario de Workers AI para toda la cuenta: 0.11 USD. */
export const CUPO_GRATIS_DIA_MICRO = 110_000;
/** Tope por defecto del préstamo: 0.01 USD al día (la variable PRESTADO_USD_DIA puede cambiarlo, hasta el cupo gratis). */
export const PRESTADO_DEFECTO_MICRO = 10_000;

export const diaUTC = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Tope propio del préstamo en millonésimas: la variable puede subirlo o bajarlo, pero nunca pasa del cupo gratis diario
 * de la cuenta (así el préstamo nunca genera cobro). Valor vacío o inválido: el de por defecto.
 */
export function topePrestadoMicro(env: Pick<Env, "PRESTADO_USD_DIA">): number {
  const crudo = env.PRESTADO_USD_DIA;
  const n = Number(crudo);
  const propio = crudo === undefined || crudo === "" || !Number.isFinite(n) ? PRESTADO_DEFECTO_MICRO : Math.max(0, Math.round(n * 1_000_000));
  return Math.min(propio, CUPO_GRATIS_DIA_MICRO);
}
