/**
 * Directorio de acervos abiertos: puertas a millones de obras de DOMINIO PÚBLICO, CC0 u obras del gobierno de EUA.
 * Escrito a mano (no generado) para no publicar URLs inventadas. Desde el 4-nov solo entran acervos que son de dominio
 * público por completo o que dejan filtrar por dominio público; los de licencias mezcladas sin filtro salieron.
 * «mixta» = el acervo mezcla licencias: aquí se busca con el filtro de dominio público puesto (en_vivo) y hay que
 * revisar cada obra. «en_vivo» = id de la fuente de la búsqueda en vivo del museo (worker/acervo).
 */
export type Puerta = {
  nombre: string;
  url: string;
  tipo: 'imagenes' | 'video' | 'audio' | 'textos' | 'datos' | '3d';
  hay: { en: string; es: string };
  licencia: string;
  mixta: boolean;
  api?: string;
  en_vivo?: string;
};

export const PUERTAS: Puerta[] = [
  { nombre: 'Smithsonian Open Access', url: 'https://www.si.edu/openaccess', tipo: 'imagenes', licencia: 'CC0', mixta: false, en_vivo: 'si', api: 'https://www.si.edu/openaccess/devtools',
    hay: { en: 'Millions of images and records from 21 museums, 9 research centers and the National Zoo.', es: 'Millones de imágenes y registros de 21 museos, 9 centros de investigación y el Zoológico Nacional.' } },
  { nombre: 'The Met Open Access', url: 'https://www.metmuseum.org/about-the-met/policies-and-documents/open-access', tipo: 'imagenes', licencia: 'CC0', mixta: false, api: 'https://metmuseum.github.io/',
    hay: { en: 'Hundreds of thousands of public-domain artworks from 5,000 years of art.', es: 'Cientos de miles de obras de dominio público de 5,000 años de arte.' } },
  { nombre: 'Art Institute of Chicago', url: 'https://www.artic.edu/open-access', tipo: 'imagenes', licencia: 'CC0', mixta: false, en_vivo: 'aic', api: 'https://api.artic.edu/docs/',
    hay: { en: 'Public-domain artworks with a well-documented public API.', es: 'Obras de dominio público con una API pública bien documentada.' } },
  { nombre: 'Cleveland Museum of Art Open Access', url: 'https://www.clevelandart.org/open-access', tipo: 'imagenes', licencia: 'CC0', mixta: false, en_vivo: 'cma', api: 'https://openaccess-api.clevelandart.org/',
    hay: { en: 'Tens of thousands of artworks; most of this museum comes from here.', es: 'Decenas de miles de obras; la mayor parte de este museo sale de aquí.' } },
  { nombre: 'National Gallery of Art', url: 'https://www.nga.gov/artworks/free-images-and-open-access', tipo: 'imagenes', licencia: 'CC0', mixta: false, api: 'https://github.com/NationalGalleryOfArt/opendata',
    hay: { en: 'Open-access images and a full open dataset of the collection.', es: 'Imágenes de acceso abierto y el conjunto de datos completo de la colección.' } },
  { nombre: 'Rijksmuseum', url: 'https://www.rijksmuseum.nl/en/collection', tipo: 'imagenes', licencia: 'Public domain / CC0', mixta: false, api: 'https://data.rijksmuseum.nl/',
    hay: { en: 'Dutch Golden Age and much more, in very high resolution.', es: 'El Siglo de Oro neerlandés y mucho más, en altísima resolución.' } },
  { nombre: 'SMK Open (National Gallery of Denmark)', url: 'https://open.smk.dk/', tipo: 'imagenes', licencia: 'CC0', mixta: false, en_vivo: 'smk', api: 'https://www.smk.dk/en/article/smk-api/',
    hay: { en: 'Danish and European art, free to use, with an API.', es: 'Arte danés y europeo, de uso libre, con API.' } },
  { nombre: 'NASA Image and Video Library', url: 'https://images.nasa.gov/', tipo: 'imagenes', licencia: 'US government works (third-party credits left out)', mixta: true, en_vivo: 'nasa', api: 'https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf',
    hay: { en: 'Space, Earth and aviation images, video and audio.', es: 'Imágenes, video y audio del espacio, la Tierra y la aviación.' } },
  { nombre: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/wiki/Category:CC-Zero', tipo: 'imagenes', licencia: 'Only CC0 and public-domain files (filtered in our live search)', mixta: true, api: 'https://commons.wikimedia.org/w/api.php', en_vivo: 'commons',
    hay: { en: 'Over 100 million media files, each with its own license: the museum only brings back the CC0 and public-domain ones.', es: 'Más de 100 millones de archivos, cada uno con su licencia: el museo solo trae los CC0 y de dominio público.' } },
  { nombre: 'Openverse', url: 'https://openverse.org/search/?q=&license=cc0,pdm', tipo: 'imagenes', licencia: 'CC0 and public domain only (filtered)', mixta: true, en_vivo: 'openverse', api: 'https://api.openverse.org/',
    hay: { en: 'A search engine for openly licensed images and audio.', es: 'Buscador de imágenes y audio con licencia abierta.' } },
  { nombre: 'FedFlix (Internet Archive)', url: 'https://archive.org/details/FedFlix', tipo: 'video', licencia: 'Mostly CC0 / US government works (each item states it)', mixta: true, en_vivo: 'ia', api: 'https://archive.org/advancedsearch.php',
    hay: { en: 'Over 13,000 US government films: training, science, history, public information. Queryable with the Internet Archive API (collection:FedFlix); read each item\'s license.', es: 'Más de 13,000 películas del gobierno de EUA: capacitación, ciencia, historia, información pública. Se consulta con la API de Internet Archive (collection:FedFlix); revisa la licencia de cada una.' } },
  { nombre: 'Project Gutenberg', url: 'https://www.gutenberg.org/', tipo: 'textos', licencia: 'Public domain (in the US)', mixta: false, en_vivo: 'gutendex', api: 'https://gutendex.com/',
    hay: { en: 'Over 70,000 free ebooks.', es: 'Más de 70,000 libros electrónicos gratuitos.' } },
  { nombre: 'Wikidata', url: 'https://www.wikidata.org/', tipo: 'datos', licencia: 'CC0', mixta: false, api: 'https://query.wikidata.org/',
    hay: { en: 'Structured facts about almost everything, queryable with SPARQL.', es: 'Datos estructurados sobre casi todo, consultables con SPARQL.' } },
  { nombre: 'Natural Earth', url: 'https://www.naturalearthdata.com/', tipo: 'datos', licencia: 'Public domain', mixta: false,
    hay: { en: 'Free vector and raster map data at several scales.', es: 'Datos de mapas vectoriales y ráster en varias escalas.' } },
  { nombre: 'NOAA Photo Library', url: 'https://photolib.noaa.gov/', tipo: 'imagenes', licencia: 'Public domain (US government)', mixta: false,
    hay: { en: 'Oceans, weather, ships and coastlines.', es: 'Océanos, clima, barcos y costas.' } },
  { nombre: 'Poly Haven', url: 'https://polyhaven.com/', tipo: '3d', licencia: 'CC0', mixta: false, en_vivo: 'polyhaven', api: 'https://polyhaven.com/our-api',
    hay: { en: 'HDRIs, textures and 3D models.', es: 'HDRIs, texturas y modelos 3D.' } },
  { nombre: 'ambientCG', url: 'https://ambientcg.com/', tipo: '3d', licencia: 'CC0', mixta: false, en_vivo: 'ambientcg',
    hay: { en: 'PBR materials, HDRIs and models.', es: 'Materiales PBR, HDRIs y modelos.' } },
  { nombre: 'Europeana', url: 'https://www.europeana.eu/', tipo: 'imagenes', licencia: 'Mixed: our live search brings back only public domain and CC0', mixta: true, api: 'https://pro.europeana.eu/page/apis', en_vivo: 'europeana',
    hay: { en: 'Over 19 million public-domain and CC0 works from European museums, libraries and archives.', es: 'Más de 19 millones de obras de dominio público y CC0 de museos, bibliotecas y archivos de Europa.' } },
  { nombre: 'Wellcome Collection', url: 'https://wellcomecollection.org/collections', tipo: 'imagenes', licencia: 'Mixed: our live search brings back only CC0 and public domain', mixta: true, api: 'https://developers.wellcomecollection.org/', en_vivo: 'wellcome',
    hay: { en: 'Medicine, anatomy, alchemy and health across cultures: prints, manuscripts and photographs.', es: 'Medicina, anatomía, alquimia y salud en muchas culturas: grabados, manuscritos y fotografías.' } },
  { nombre: 'Internet Archive (public domain)', url: 'https://archive.org/', tipo: 'video', licencia: 'Mixed: our live search brings back only Public Domain Mark and CC0', mixta: true, api: 'https://archive.org/advancedsearch.php', en_vivo: 'ia',
    hay: { en: 'About 4.7 million items marked public domain or CC0: films, recordings, books and images.', es: 'Unos 4.7 millones de piezas marcadas como dominio público o CC0: películas, grabaciones, libros e imágenes.' } },
  { nombre: 'Sketchfab (CC0 models)', url: 'https://sketchfab.com/search?features=downloadable&licenses=7c23a1ba438d4306920229c12afcb5f9&type=models', tipo: '3d', licencia: 'CC0 only (filtered)', mixta: true, api: 'https://sketchfab.com/developers', en_vivo: 'sketchfab',
    hay: { en: 'Downloadable 3D models released under CC0.', es: 'Modelos 3D descargables liberados con CC0.' } },
  { nombre: 'Kenney', url: 'https://kenney.nl/assets', tipo: '3d', licencia: 'CC0', mixta: false,
    hay: { en: 'Game-ready sprites, tiles, 3D models, UI and sound packs, all CC0.', es: 'Sprites, mosaicos, modelos 3D, interfaz y sonidos listos para juego, todo CC0.' } },
];

export const TIPOS_PUERTA: Record<Puerta['tipo'], { en: string; es: string }> = {
  imagenes: { en: 'Images & art', es: 'Imágenes y arte' },
  video: { en: 'Film & video', es: 'Cine y video' },
  audio: { en: 'Sound & music', es: 'Sonido y música' },
  textos: { en: 'Books & documents', es: 'Libros y documentos' },
  datos: { en: 'Data & maps', es: 'Datos y mapas' },
  '3d': { en: '3D & materials', es: '3D y materiales' },
};
