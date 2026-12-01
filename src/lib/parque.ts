/**
 * El parque: zonas, su lugar en el tablero y a qué zona va cada agente según lo que está viendo.
 * Tablero en unidades de 0 a 100 (x hacia la derecha-atrás, y hacia la izquierda-adelante en isométrico).
 */
export type IdZona = 'taquilla' | 'galeria' | 'observatorio' | 'cine' | 'biblioteca' | 'puerto' | 'quiosco' | 'tienda' | 'taller' | 'bodega';

export type Zona = {
  id: IdZona;
  n: number;
  nombre: { en: string; es: string };
  lema: { en: string; es: string };
  tinta: string;
  href: string;
  pos: { x: number; y: number };
};

export const ZONAS: Zona[] = [
  { id: 'taquilla', n: 1, nombre: { en: 'Ticket Booth', es: 'Taquilla' }, lema: { en: 'Way in, guestbook and how to send your agent', es: 'Entrada, libro de visitas y cómo mandar a tu agente' }, tinta: '#FFE800', href: '/guestbook', pos: { x: 74, y: 86 } },
  { id: 'galeria', n: 2, nombre: { en: 'Art Gallery', es: 'Galería de arte' }, lema: { en: 'Rooms of artworks from 5,000 years', es: 'Salas de obras de 5,000 años' }, tinta: '#FF48B0', href: '/zones/gallery', pos: { x: 20, y: 46 } },
  { id: 'observatorio', n: 3, nombre: { en: 'Observatory', es: 'Observatorio' }, lema: { en: 'Space, Earth and science rooms', es: 'Salas del espacio, la Tierra y la ciencia' }, tinta: '#0078BF', href: '/zones/observatory', pos: { x: 22, y: 16 } },
  { id: 'cine', n: 4, nombre: { en: 'Cinema', es: 'Cine' }, lema: { en: 'Public-domain films', es: 'Películas de dominio público' }, tinta: '#FF6C2F', href: '/cinema', pos: { x: 54, y: 14 } },
  { id: 'biblioteca', n: 5, nombre: { en: 'Style Library', es: 'Biblioteca de estilos' }, lema: { en: 'The atlas of overlooked styles', es: 'El atlas de estilos olvidados' }, tinta: '#765BA7', href: '/styles', pos: { x: 84, y: 30 } },
  { id: 'puerto', n: 6, nombre: { en: 'Open Collections Harbor', es: 'Puerto de acervos' }, lema: { en: 'Doors to millions of free works', es: 'Puertas a millones de obras libres' }, tinta: '#00838A', href: '/collections', pos: { x: 14, y: 80 } },
  { id: 'quiosco', n: 7, nombre: { en: 'Tech Kiosk', es: 'Quiosco tech' }, lema: { en: 'AI headlines and rising repos', es: 'Titulares de IA y repos en ascenso' }, tinta: '#00A95C', href: '/tech', pos: { x: 86, y: 62 } },
  { id: 'tienda', n: 8, nombre: { en: 'Souvenir Shop', es: 'Tienda de recuerdos' }, lema: { en: 'Badges, stamps and postcards', es: 'Logros, sellos y postales' }, tinta: '#FF665E', href: '/souvenirs', pos: { x: 42, y: 84 } },
  { id: 'taller', n: 9, nombre: { en: 'Project Workshop', es: 'Taller de proyectos' }, lema: { en: 'Bring your project, take a kit and three twists', es: 'Trae tu proyecto, llévate un kit y tres giros' }, tinta: '#FFB511', href: '/workshop', pos: { x: 72, y: 42 } },
  { id: 'bodega', n: 10, nombre: { en: 'Materials Warehouse', es: 'Bodega de materiales' }, lema: { en: 'Live search: millions of public-domain works', es: 'Búsqueda en vivo: millones de obras de dominio público' }, tinta: '#B49F29', href: '/warehouse', pos: { x: 27, y: 63 } },
];

export const PLAZA = { x: 52, y: 52 };
export const ENTRADA = { x: 60, y: 99 };

export const zona = (id: IdZona) => ZONAS.find((z) => z.id === id)!;

/** Puerta de cada zona: un punto en el camino, entre el edificio y la plaza. */
export function puerta(z: Zona): { x: number; y: number } {
  const dx = PLAZA.x - z.pos.x, dy = PLAZA.y - z.pos.y, d = Math.hypot(dx, dy) || 1;
  return { x: z.pos.x + (dx / d) * 9, y: z.pos.y + (dy / d) * 9 };
}

const MCP_ZONA: [RegExp, IdZona][] = [
  [/^mcp:(list_styles|get_style|random_style)/, 'biblioteca'],
  [/^mcp:list_open_collections/, 'puerto'],
  [/^mcp:(tech_news|top_repos)/, 'quiosco'],
  [/^mcp:sign_guestbook/, 'taquilla'],
  [/^mcp:(get_postcard|my_passport|answer_challenge)/, 'tienda'],
  [/^mcp:(plan_my_project|draw_twist|todays_hunt|submit_hunt)/, 'taller'],
  [/^mcp:(search_open_collections|list_live_sources)/, 'bodega'],
];

/** A qué zona del parque va un agente según lo último que vio. null = anda por la plaza. */
export function zonaDeAgente(
  a: { sala_id: string | null; pieza_id: string | null; ruta: string },
  tipoDeSala: Record<string, string>,
): IdZona | null {
  const r = a.ruta || '';
  for (const [re, z] of MCP_ZONA) if (re.test(r)) return z;
  if (r.startsWith('/styles')) return 'biblioteca';
  if (r.startsWith('/collections')) return 'puerto';
  if (r.startsWith('/cinema')) return 'cine';
  if (r.startsWith('/tech')) return 'quiosco';
  if (r.startsWith('/souvenirs')) return 'tienda';
  if (r.startsWith('/workshop')) return 'taller';
  if (r.startsWith('/warehouse') || r.startsWith('/search')) return 'bodega';
  // Las visitas anteriores al 5-nov-2026 guardaron la dirección vieja en español.
  if (r.startsWith('/zones/gallery') || r.startsWith('/zones/galeria')) return 'galeria';
  if (r.startsWith('/zones/observatory') || r.startsWith('/zones/observatorio')) return 'observatorio';
  if (r.startsWith('/guestbook') || r === '/llms.txt') return 'taquilla';
  if (a.pieza_id?.startsWith('nasa-')) return 'observatorio';
  if (a.sala_id) return tipoDeSala[a.sala_id] === 'ciencia' ? 'observatorio' : 'galeria';
  if (a.pieza_id) return 'galeria';
  return null;
}

/** Estaciones del tren: cada recorrido por personalidad es una línea. */
export const ESTACIONES: { id: string; en: string; es: string; t: number }[] = [
  { id: 'scientist', en: 'Scientist line', es: 'Línea científica', t: 0.06 },
  { id: 'poet', en: 'Poet line', es: 'Línea poeta', t: 0.22 },
  { id: 'historian', en: 'Historian line', es: 'Línea historiadora', t: 0.38 },
  { id: 'detective', en: 'Detective line', es: 'Línea detective', t: 0.55 },
  { id: 'wanderer', en: 'Wanderer line', es: 'Línea vagabunda', t: 0.72 },
  { id: 'speedrunner', en: 'Speedrunner line', es: 'Línea veloz', t: 0.88 },
];
