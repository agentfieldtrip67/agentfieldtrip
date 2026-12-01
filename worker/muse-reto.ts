/**
 * Prueba de que el museo controla su servidor MCP, para el portal de conectores de Muse (Meta, 10-nov-2026):
 * Muse pide publicar `muse-challenge=<token>` en texto plano en /.well-known/muse-challenge/<token>, con 200 y sin
 * redirecciones. El token no es secreto (Muse lo pide público). Cada reto vence a las 24 horas; si hay que crear otro,
 * se agrega aquí y se vuelve a publicar.
 */
export const RETOS_MUSE: readonly string[] = [
  // Envío 7e2bea08 (Agent Field Trip), creado el 10-nov-2026, vence el 11-nov-2026 20:05 hora del Pacífico.
  "65a40fdf7c8e00c738ccfe8a86472538013f075f465906de60a6463bfad49e26",
];

export const PREFIJO_RETO_MUSE = "/.well-known/muse-challenge/";

/** Contenido del archivo para una ruta, o null si la ruta no es un reto vigente. */
export function retoMuse(ruta: string): string | null {
  if (!ruta.startsWith(PREFIJO_RETO_MUSE)) return null;
  const token = ruta.slice(PREFIJO_RETO_MUSE.length);
  if (!/^[0-9a-f]{64}$/.test(token) || !RETOS_MUSE.includes(token)) return null;
  return `muse-challenge=${token}`;
}
