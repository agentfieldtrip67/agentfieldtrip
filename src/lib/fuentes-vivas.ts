import type { TipoMaterial } from './acervo-vivo';

/**
 * Lista estática de las fuentes de la búsqueda en vivo, para las páginas (el Worker tiene la suya, con el código de
 * cada adaptador, en worker/acervo/fuentes.ts). La prueba worker/acervo-paginas.test.ts revisa que las dos coincidan.
 */
export const FUENTES_PUBLICAS: { id: string; nombre: string; tipos: TipoMaterial[]; llave?: 'SMITHSONIAN_LLAVE' | 'EUROPEANA_LLAVE' }[] = [
  { id: 'cma', nombre: 'Cleveland Museum of Art', tipos: ['imagen'] },
  { id: 'aic', nombre: 'Art Institute of Chicago', tipos: ['imagen'] },
  { id: 'wellcome', nombre: 'Wellcome Collection', tipos: ['imagen', 'mapa'] },
  { id: 'smk', nombre: 'SMK, National Gallery of Denmark', tipos: ['imagen', 'mapa'] },
  { id: 'mia', nombre: 'Minneapolis Institute of Art', tipos: ['imagen'] },
  { id: 'nasa', nombre: 'NASA Image and Video Library', tipos: ['imagen', 'mapa', 'sonido', 'pelicula'] },
  { id: 'ia', nombre: 'Internet Archive', tipos: ['imagen', 'mapa', 'pelicula', 'sonido', 'libro'] },
  { id: 'commons', nombre: 'Wikimedia Commons', tipos: ['imagen', 'mapa'] },
  { id: 'openverse', nombre: 'Openverse', tipos: ['imagen', 'mapa', 'sonido'] },
  { id: 'gutendex', nombre: 'Project Gutenberg (Gutendex)', tipos: ['libro'] },
  { id: 'polyhaven', nombre: 'Poly Haven', tipos: ['3d', 'textura'] },
  { id: 'ambientcg', nombre: 'ambientCG', tipos: ['textura'] },
  { id: 'sketchfab', nombre: 'Sketchfab', tipos: ['3d'] },
  { id: 'si', nombre: 'Smithsonian Open Access', tipos: ['imagen', 'mapa'], llave: 'SMITHSONIAN_LLAVE' },
  { id: 'europeana', nombre: 'Europeana', tipos: ['imagen', 'mapa', 'sonido', 'pelicula', 'libro', '3d'], llave: 'EUROPEANA_LLAVE' },
];
