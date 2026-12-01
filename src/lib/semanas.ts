/**
 * Fechas de la rotación semanal, sin dependencias (lo usa también el navegador: src/components/Rota.tsx).
 * Las salas abren y cierran en lunes; una «semana» es el lunes UTC con que empieza.
 */
export const masDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

/** Lunes (UTC) de la semana de una fecha «YYYY-MM-DD». */
export const lunesDe = (iso: string) => masDias(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
