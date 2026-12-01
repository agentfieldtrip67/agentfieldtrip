/**
 * Direcciones viejas en español → nuevas en inglés (decisión de Jossafat, 5-nov-2026: el museo se promociona en inglés).
 *
 * Las salas y los estilos salieron con ids en español (/rooms/la-mesa-esta-servida). Desde el 5-nov sus ids son en
 * inglés (/rooms/the-table-is-set). `contenido/ids_en.json` guarda el mapa y no cambia: lo que ya está en Google, en
 * IndexNow o en la memoria de un agente sigue llegando, con un 301 a la dirección nueva.
 */
import idsEn from "../contenido/ids_en.json";

const SALAS: Record<string, string> = idsEn.rooms;
const ESTILOS: Record<string, string> = idsEn.styles;

/** Edificios con dirección propia: el id interno (galeria) no cambia; solo la dirección pública. */
export const ZONAS_VIEJAS: Record<string, string> = { galeria: "gallery", observatorio: "observatory" };

const tiene = (o: Record<string, string>, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Id de sala vigente: el nuevo si `id` es uno viejo; si no, el mismo. */
export function idSala(id: string): string {
  return tiene(SALAS, id) ? SALAS[id] : id;
}

const ORIGINAL_SALA: Record<string, string> = Object.fromEntries(Object.entries(SALAS).map(([v, n]) => [n, v]));

/** Id con el que la sala salió por primera vez (el viejo en español), para lo que no debe cambiar nunca (guid del RSS). */
export function idOriginalSala(id: string): string {
  return tiene(ORIGINAL_SALA, id) ? ORIGINAL_SALA[id] : id;
}

/** Id de estilo vigente: el nuevo si `id` es uno viejo; si no, el mismo. */
export function idEstilo(id: string): string {
  return tiene(ESTILOS, id) ? ESTILOS[id] : id;
}

/**
 * Ruta guardada en `visitas` (de antes del cambio) con ids vigentes: «/rooms/<viejo>.json» → «/rooms/<nuevo>.json»,
 * «/zones/galeria» → «/zones/gallery», «mcp:get_style/<viejo>» → «mcp:get_style/<nuevo>». Lo demás queda igual.
 */
export function rutaVigente(ruta: string): string {
  const mcp = ruta.match(/^mcp:get_style\/([a-z0-9-]{1,90})$/);
  if (mcp) return `mcp:get_style/${idEstilo(mcp[1])}`;
  if (!ruta.startsWith("/")) return ruta;
  try {
    const nueva = redireccionIdViejo(new URL(ruta, "https://x.invalid"));
    return nueva ? new URL(nueva).pathname : ruta;
  } catch {
    return ruta;
  }
}

/**
 * Si la dirección usa un id viejo, devuelve la nueva (ruta + consulta) para un 301. Si no, null.
 * Cubre /rooms/<id>[.json|.md], /styles/<id>[.json|.md], /carteles/<id>[-720].webp, /zones/<edificio> y ?room=<id>.
 */
export function redireccionIdViejo(url: URL): string | null {
  let ruta = url.pathname;
  const sala = ruta.match(/^\/rooms\/([a-z0-9-]{1,90})(\.json|\.md)?$/);
  const estilo = ruta.match(/^\/styles\/([a-z0-9-]{1,90})(\.json|\.md)?$/);
  const cartel = ruta.match(/^\/carteles\/([a-z0-9-]{1,90}?)(-720)?\.webp$/);
  const zona = ruta.match(/^\/zones\/([a-z]+)\/?$/);
  if (sala && tiene(SALAS, sala[1]) && SALAS[sala[1]] !== sala[1]) ruta = `/rooms/${SALAS[sala[1]]}${sala[2] ?? ""}`;
  else if (estilo && tiene(ESTILOS, estilo[1]) && ESTILOS[estilo[1]] !== estilo[1]) ruta = `/styles/${ESTILOS[estilo[1]]}${estilo[2] ?? ""}`;
  else if (cartel && tiene(SALAS, cartel[1]) && SALAS[cartel[1]] !== cartel[1]) ruta = `/carteles/${SALAS[cartel[1]]}${cartel[2] ?? ""}.webp`;
  else if (zona && tiene(ZONAS_VIEJAS, zona[1])) ruta = `/zones/${ZONAS_VIEJAS[zona[1]]}`;

  const params = new URLSearchParams(url.search);
  const room = params.get("room");
  let cambioConsulta = false;
  // ?room= solo cuenta en una pieza (/pieces/<id>[.json|.md]): así nunca se reenvía una ruta ajena como «//otro.com».
  if (room && /^\/pieces\/[a-z0-9][a-z0-9_-]{0,80}(\.json|\.md)?$/.test(ruta) && tiene(SALAS, room) && SALAS[room] !== room) {
    params.set("room", SALAS[room]);
    cambioConsulta = true;
  }
  if (ruta === url.pathname && !cambioConsulta) return null;
  const q = params.toString();
  // Siempre una dirección absoluta del mismo sitio: ningún tramo de la ruta puede leerse como otro servidor.
  return `${url.origin}${ruta}${q ? `?${q}` : ""}`;
}
