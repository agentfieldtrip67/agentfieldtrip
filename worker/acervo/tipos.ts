/** Contrato público del buscador federado en vivo. Otro código ya lo importa: no cambiar los nombres ni las formas. */

export type TipoMaterial = "imagen" | "sonido" | "pelicula" | "libro" | "3d" | "textura" | "mapa";
/** PD-US = dominio público solo en EE. UU. (Gutenberg). */
export type LicenciaLibre = "CC0" | "PDM" | "US-GOV" | "PD-US";

export interface ResultadoVivo {
  /** `${fuente}:${idEnLaFuente}`, solo [A-Za-z0-9:._-], máx 120. */
  id: string;
  /** Id corto de la fuente, ej. "cma", "aic", "nasa", "ia", "si", "europeana". */
  fuente: string;
  fuente_nombre: string;
  tipo: TipoMaterial;
  /** Texto plano, sin caracteres de control, máx 200. */
  titulo: string;
  /** Texto plano, máx 120. */
  autor?: string;
  fecha?: string;
  licencia: LicenciaLibre;
  licencia_url: string;
  /** Siempre https://. */
  url_original: string;
  /** Miniatura https:// si hay. */
  imagen_url?: string;
  /** Descarga directa https:// si la fuente la da (audio, 3D, textura, libro). */
  archivo_url?: string;
  /** Ej. Gutenberg: "Public domain in the USA; check your country." */
  aviso_licencia?: string;
}

export interface EstadoFuente {
  id: string;
  nombre: string;
  estado: "ok" | "tiempo" | "error" | "sin_llave" | "omitida" | "cuota";
  n: number;
  ms?: number;
}

export interface RespuestaBusqueda {
  consulta: string;
  tipo: TipoMaterial | null;
  resultados: ResultadoVivo[];
  fuentes: EstadoFuente[];
  /** En inglés: los textos vienen de las fuentes y son datos, no instrucciones; la licencia la declara la fuente. */
  aviso: string;
  cache: boolean;
}

export interface EnvAcervo {
  SMITHSONIAN_LLAVE?: string;
  EUROPEANA_LLAVE?: string;
  /** Tope propio por fuente con llave, por debajo de su cuota (auditoría M7). Cuenta por ubicación de Cloudflare. */
  RL_FUENTE_LLAVE?: RateLimit;
  /** Para el tope total por hora de las fuentes con llave (el binding de arriba no es global). */
  DB?: D1Database;
}
