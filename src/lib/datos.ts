/**
 * Lectura del contenido en tiempo de construcción (Server Components, exportación estática).
 * Lo genera contenido/exportar.py; aquí solo se lee.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export type Bi = { en: string; es: string };

export type SalaIndice = {
  id: string; orden: number; tipo: string; titulo: Bi; premisa: Bi; cartel: string | null;
  abre: string; cierra: string; n: number; portada: string;
  /** Solo en la temporada 2 (curada en local con NVIDIA Nemotron). */
  temporada?: number;
};

export type Sala = SalaIndice & {
  texto: Bi; para_agentes: Bi; pregunta_final: Bi; recorrido: { id: string; nota: Bi }[];
  /** Solo en las salas de la temporada 2 (curadas en local con NVIDIA Nemotron, contenido/curar_nemotron.py). */
  temporada?: number; curada_por?: string;
};

export type LadoFicha = {
  titulo: string; se_ve: string; contexto: string; como_mirarla: string; dato_curioso: string; preguntas: string[];
};

export type Pieza = {
  id: string; titulo: Bi; titulo_original: string; autor: string; fecha: string; cultura: string; tecnica: string; tecnica_en?: string;
  fuente: string; licencia: string; licencia_en?: string; licencia_url: string; credito: string; url_original: string; imagen_url: string;
  ficha: { en: LadoFicha; es: LadoFicha }; etiquetas: { en: string[]; es: string[] }; objetos: string[];
  colores: string[]; animo: string[]; epoca: string; certeza: string; advertencias: string[];
  capa: null | {
    voces: { guia: string; en: string; es: string }[];
    retos: { pregunta: Bi; pista: Bi; tipo?: 'lectura' | 'mirada' }[];
    conexiones: string[];
  };
  salas: string[]; escrita_por: string;
};

export type PiezaMini = {
  id: string; titulo: Bi; autor: string; fecha: string; fuente: string; imagen_url: string; colores: string[];
  etiquetas: string[]; salas: string[];
};

const RAIZ = path.join(process.cwd(), 'contenido', 'export');
const cache = new Map<string, unknown>();

function leer<T>(rel: string): T {
  if (!cache.has(rel)) cache.set(rel, JSON.parse(readFileSync(path.join(RAIZ, rel), 'utf8')));
  return cache.get(rel) as T;
}

export const salas = () => leer<SalaIndice[]>('salas.json');
export const sala = (id: string) => leer<Sala>(`salas/${id}.json`);
export const piezasMini = () => leer<PiezaMini[]>('piezas.json');
export const pieza = (id: string) => leer<Pieza>(`piezas/${id}.json`);

type LadoEstilo = {
  resumen: string; vocabulario_visual: string; composicion: string; textura_y_tecnica: string; tipografia: string;
  por_que_poco_usado: string; errores_al_imitarlo: string; ideas_hoy: string[];
};
export type EstiloIndice = {
  id: string; nombre: Bi; categoria: string; epoca: string; origen: string; poco_usado: number; paleta: string[];
  resumen: Bi; n_ejemplos: number;
};
export type Estilo = Omit<EstiloIndice, 'resumen' | 'n_ejemplos'> & {
  en: LadoEstilo; es: LadoEstilo; prompt_en: string; palabras_prompt: string[]; evitar_en_prompt: string[];
  referencias: string[]; nota_cultural: string; ejemplos: string[]; escrita_por: string;
};

/** El Atlas puede no existir todavía: entonces la lista viene vacía. */
export const estilos = (): EstiloIndice[] => {
  try {
    return leer<EstiloIndice[]>('estilos.json');
  } catch {
    return [];
  }
};
export type Pelicula = {
  id: string; ia_id: string; titulo: string; anio: number | null; descripcion: string; duracion: string;
  temas: string[]; licencia: string; licencia_url: string; url_original: string; miniatura: string; fuente: string;
};

/** El Cine puede no existir todavía: entonces la lista viene vacía. */
export const cine = (): Pelicula[] => {
  try {
    return leer<Pelicula[]>('cine.json');
  } catch {
    return [];
  }
};
export const estilo = (id: string) => leer<Estilo>(`estilos/${id}.json`);

export type Estado = 'abierta' | 'proxima' | 'archivo';

/** Estado de una sala en una fecha (UTC, AAAA-MM-DD). Mismo criterio que el Worker. */
export function estado(s: Pick<SalaIndice, 'abre' | 'cierra'>, hoy: string): Estado {
  if (hoy < s.abre) return 'proxima';
  if (hoy >= s.cierra) return 'archivo';
  return 'abierta';
}

export const hoyUTC = () => new Date().toISOString().slice(0, 10);

/** Primera semana de la temporada: lo que se ve abierto antes de la fecha de arranque. */
export function salasAbiertas(hoy = hoyUTC()): SalaIndice[] {
  const todas = salas();
  const inicio = todas.reduce((m, s) => (s.abre < m ? s.abre : m), todas[0]?.abre ?? hoy);
  const ref = hoy < inicio ? inicio : hoy;
  return todas.filter((s) => estado(s, ref) === 'abierta');
}

export function fechaBonita(iso: string, idioma: 'en' | 'es'): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(idioma === 'en' ? 'en-US' : 'es-MX', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export const SITIO = 'https://agentfieldtrip.com';
