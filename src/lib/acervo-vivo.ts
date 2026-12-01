/**
 * Datos compartidos del acervo vivo entre la vitrina (Next) y el Worker: tipos de material con su nombre y los
 * dominios de imagen que la búsqueda en vivo puede devolver (los mismos que permite la CSP en public/_headers).
 */
export type TipoMaterial = 'imagen' | 'sonido' | 'pelicula' | 'libro' | '3d' | 'textura' | 'mapa';

export const TIPOS: { id: TipoMaterial; nombre: { en: string; es: string }; ejemplo: string }[] = [
  { id: 'imagen', nombre: { en: 'Images & art', es: 'Imágenes y arte' }, ejemplo: 'lighthouse' },
  { id: 'mapa', nombre: { en: 'Maps', es: 'Mapas' }, ejemplo: 'island' },
  { id: 'sonido', nombre: { en: 'Sound', es: 'Sonido' }, ejemplo: 'rain' },
  { id: 'pelicula', nombre: { en: 'Film', es: 'Cine' }, ejemplo: 'rocket' },
  { id: 'libro', nombre: { en: 'Books', es: 'Libros' }, ejemplo: 'pirates' },
  { id: '3d', nombre: { en: '3D models', es: 'Modelos 3D' }, ejemplo: 'chair' },
  { id: 'textura', nombre: { en: 'Textures', es: 'Texturas' }, ejemplo: 'wood' },
];

/**
 * Dominios de miniaturas que la vitrina deja cargar. Sin www.artic.edu: su servidor de imágenes pone un reto de
 * Cloudflare (403) a quien no es un navegador común, y no se sortea; sus resultados salen sin miniatura. Un resultado cuya imagen no esté aquí sale sin miniatura
 * (el Worker la quita) para que una fuente no pueda colar imágenes de cualquier sitio en la página.
 */
export const HOSTS_IMAGEN: string[] = [
  'openaccess-cdn.clevelandart.org',
  'images-assets.nasa.gov',
  'archive.org',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'iiif.wellcomecollection.org',
  'iip-thumb.smk.dk',
  '1.api.artsmia.org',
  'api.openverse.org',
  'ids.si.edu',
  'api.europeana.eu',
  'cdn.polyhaven.com',
  'acg-media.struffelproductions.com',
  'media.sketchfab.com',
  'www.gutenberg.org',
];

/** ¿La URL es https y de un dominio de la lista (o un subdominio de archive.org, que reparte por servidores)? */
export function imagenPermitida(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    return HOSTS_IMAGEN.includes(u.hostname) || u.hostname.endsWith('.archive.org');
  } catch {
    return false;
  }
}
