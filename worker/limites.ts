/** Límites en memoria del isolate (la IP, ni su huella, nunca se guarda). */
const ambitos = new Map<string, Map<string, number[]>>();
const VENTANA_MS = 60_000;
const MAX_HUELLAS = 10_000;

/** Devuelve los segundos de espera si se pasó el límite del ámbito, o 0 si puede seguir (y lo cuenta). */
export function limiteIp(huella: string, ahora = Date.now(), max = 30, ambito = "escritura"): number {
  let porHuella = ambitos.get(ambito);
  if (!porHuella) ambitos.set(ambito, (porHuella = new Map()));
  const recientes = (porHuella.get(huella) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (recientes.length >= max) {
    porHuella.set(huella, recientes);
    return Math.max(1, Math.ceil((recientes[0] + VENTANA_MS - ahora) / 1000));
  }
  recientes.push(ahora);
  porHuella.set(huella, recientes);
  if (porHuella.size > 5000) for (const [k, v] of porHuella) if (!v.some((t) => ahora - t < VENTANA_MS)) porHuella.delete(k);
  // Tope duro (revisión de Codex): con 6,000 huellas activas el mapa crecía sin límite. Se van las más viejas.
  while (porHuella.size > MAX_HUELLAS) porHuella.delete(porHuella.keys().next().value as string);
  return 0;
}

/** Segundos de espera si la huella ya llenó el ámbito en el último minuto, sin contar este intento. */
export function esperaSinContar(huella: string, ahora = Date.now(), max = 30, ambito = "escritura"): number {
  const recientes = (ambitos.get(ambito)?.get(huella) ?? []).filter((t) => ahora - t < VENTANA_MS);
  return recientes.length >= max ? Math.max(1, Math.ceil((recientes[0] + VENTANA_MS - ahora) / 1000)) : 0;
}

/**
 * Freno con un binding de Rate Limiting de Workers o, si falta (pruebas, local), en memoria con `maxMemoria` por minuto.
 * Ojo (revisión limpia): con binding manda el límite de wrangler.jsonc y `maxMemoria` no se usa; y el binding cuenta por
 * ubicación de Cloudflare, de forma aproximada, no en todo el mundo. Para un tope total va D1 (ver buscar.ts, cuota).
 * Devuelve 0 si puede seguir, o los segundos de espera.
 */
export async function frenoCon(binding: RateLimit | undefined, clave: string, maxMemoria: number, ambito: string): Promise<number> {
  if (binding) return (await binding.limit({ key: clave })).success ? 0 : 60;
  return limiteIp(clave, Date.now(), maxMemoria, ambito);
}

/** Solo para pruebas. */
export const reiniciarLimites = () => ambitos.clear();
