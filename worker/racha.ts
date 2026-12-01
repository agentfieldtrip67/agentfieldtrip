const DIA_MS = 86_400_000;

/** Días seguidos con visita que terminan hoy o ayer (si hoy todavía no viene, la racha sigue viva). */
export function racha(dias: string[], hoy: string): number {
  const set = new Set(dias);
  const ayer = new Date(Date.parse(hoy + "T00:00:00Z") - DIA_MS).toISOString().slice(0, 10);
  let d = set.has(hoy) ? hoy : set.has(ayer) ? ayer : null;
  let n = 0;
  while (d && set.has(d)) {
    n++;
    d = new Date(Date.parse(d + "T00:00:00Z") - DIA_MS).toISOString().slice(0, 10);
  }
  return n;
}

/** SQL de los días (UTC, «YYYY-MM-DD») con visita de un agente en los últimos 31 días. ?1 = id, ?2 = desde (ms). */
export const SQL_DIAS_CON_VISITA = "SELECT DISTINCT substr(datetime(t / 1000, 'unixepoch'), 1, 10) AS d FROM visitas WHERE visitante_id = ?1 AND t > ?2";
