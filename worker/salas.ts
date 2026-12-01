export interface Textos {
  en: string;
  es: string;
}

/** Fila del índice `data/salas.json`. */
export interface Sala {
  id: string;
  orden: number;
  tipo: string;
  titulo: Textos;
  premisa: Textos;
  cartel: string;
  abre: string;
  cierra: string;
  n: number;
  portada: string;
}

export type EstadoSala = "abierta" | "proxima" | "archivo";

/** `hoy` es una fecha UTC «YYYY-MM-DD»; las fechas ISO se comparan bien como texto. */
export function estadoSala(sala: Pick<Sala, "abre" | "cierra">, hoy: string): EstadoSala {
  if (hoy < sala.abre) return "proxima";
  if (hoy >= sala.cierra) return "archivo";
  return "abierta";
}

export const hoyUTC = (ahora = Date.now()) => new Date(ahora).toISOString().slice(0, 10);

export const abiertasEn = (salas: Sala[], hoy: string) =>
  salas.filter((s) => estadoSala(s, hoy) === "abierta").sort((a, b) => a.orden - b.orden);

/** Las 3 salas que abren más pronto después de `hoy`. */
export function proximasTres(salas: Sala[], hoy: string): Sala[] {
  return salas
    .filter((s) => estadoSala(s, hoy) === "proxima")
    .sort((a, b) => (a.abre === b.abre ? a.orden - b.orden : a.abre < b.abre ? -1 : 1))
    .slice(0, 3);
}
