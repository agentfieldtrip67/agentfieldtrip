/**
 * Pulso del museo: lógica pura (sin Durable Object) para contar lo que pasa por el Worker minuto a minuto y
 * resumirlo para el panel de admin. Nada aquí guarda la IP ni su huella: el «origen» de una petición es solo
 * país + red (el proveedor, p. ej. «Hetzner Online GmbH») + programa (curl/8.23.0, DataForSeoBot, navegador…).
 * Las cifras son aproximadas: un isolate que se apaga antes de mandar su lote pierde unos segundos de conteo.
 */

/** Un minuto de actividad. `m` = minuto desde 1970 (Math.floor(t / 60000)), en UTC. */
export interface Cubeta {
  m: number;
  total: number;
  s2: number;
  s3: number;
  /** 4xx sin contar 429. */
  s4: number;
  s429: number;
  s5: number;
  api: number;
  mcp: number;
  pagina: number;
  /** Peticiones que intentan escribir (POST, PUT, PATCH, DELETE). */
  escrituras: number;
  /** 422: texto rechazado por la validación o la moderación. */
  rechazos: number;
  /** clave de origen (país\tred\tprograma) → peticiones. */
  origenes: Record<string, number>;
}

export interface DatoPeticion {
  t: number;
  status: number;
  ruta: string;
  metodo: string;
  pais?: string | null;
  red?: string | null;
  ua?: string | null;
}

/** Orígenes distintos que se guardan por minuto; lo demás se suma en «otros». */
export const MAX_ORIGENES_MINUTO = 200;
/** Minutos que se guardan (24 h). Los orígenes solo de los últimos 60. */
export const MINUTOS_GUARDADOS = 1440;
export const MINUTOS_CON_ORIGENES = 60;
/** Todo lo que ya no cupo, ni siquiera por red. */
export const OTROS = "\t\t(others)";
/** Programas de una red que ya no cupieron uno por uno: se suman en una fila de esa red. */
export const OTROS_PROGRAMAS = "(other programs)";
/** Filas extra por minuto para los desbordes «país + red + (other programs)». */
export const MAX_DESBORDES_MINUTO = 50;

/** Cada cuánto manda un isolate su lote al Durable Object, como máximo. */
export const CADA_MS = 5_000;

export const minutoDe = (t: number) => Math.floor(t / 60_000);

export function cubetaVacia(m: number): Cubeta {
  return { m, total: 0, s2: 0, s3: 0, s4: 0, s429: 0, s5: 0, api: 0, mcp: 0, pagina: 0, escrituras: 0, rechazos: 0, origenes: {} };
}

/**
 * Solo se deja fuera la consulta buena del propio panel (cada 10 s ensuciaría la gráfica). Todo lo demás de admin SÍ se
 * cuenta: quien prueba llaves (401, 429) o inventa rutas tiene que verse.
 */
export const seCuenta = (ruta: string, status: number) => !(ruta === "/api/v1/admin/pulso" && status === 200);

const limpio = (s: string, max: number) => s.replace(/[\t\r\n\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Lo que nunca debe guardarse como «programa»: algo que parezca IP, correo, enlace o un identificador largo. */
const PARECE_DATO = /(\d+\D+\d+\D+\d+\D+\d+)|@|:\/\/|www\.|[0-9a-f]{8,}|[0-9a-f]{0,4}:[0-9a-f]{0,4}:/i;
export const OTRO_PROGRAMA = "other program";
const seguro = (nombre: string) => (PARECE_DATO.test(nombre) ? OTRO_PROGRAMA : nombre);

/**
 * Nombre corto del programa que hizo la petición. El User-Agent lo escribe quien llama (puede mentir y puede meter
 * cualquier cosa, hasta una IP): solo pasa un nombre con forma de programa («curl/8.23.0», «DataForSeoBot»); lo que
 * parezca IP, correo, enlace o identificador largo sale como «other program». Siempre texto plano y corto.
 */
export function programaDe(ua: string | null | undefined): string {
  const u = limpio(ua ?? "", 400);
  if (!u) return "(no program name)";
  const usuario = u.match(/\b([A-Za-z][A-Za-z0-9]{0,30}-User)\b/);
  if (usuario) return seguro(usuario[1]);
  const bot = u.match(/\b([A-Za-z][A-Za-z0-9_-]{0,30}(?:bot|spider|crawler))\b/i);
  if (bot) return seguro(bot[1]);
  if (/HeadlessChrome/i.test(u)) return "HeadlessChrome";
  if (!/^Mozilla\//i.test(u)) {
    const primero = u.split(" ")[0];
    return /^[A-Za-z][A-Za-z0-9._-]{0,30}(?:\/[0-9][0-9A-Za-z.+-]{0,15})?$/.test(primero) ? seguro(primero) : OTRO_PROGRAMA;
  }
  for (const [patron, nombre] of [
    [/Edg\//, "browser: Edge"],
    [/OPR\/|Opera/, "browser: Opera"],
    [/Firefox\//, "browser: Firefox"],
    [/Chrome\//, "browser: Chrome"],
    [/Safari\//, "browser: Safari"],
  ] as const) {
    if (patron.test(u)) return nombre;
  }
  return "Mozilla (other)";
}

export function grupoDe(ruta: string): "api" | "mcp" | "pagina" {
  if (ruta.startsWith("/api/")) return "api";
  if (ruta === "/mcp" || ruta.startsWith("/mcp/") || ruta.startsWith("/.well-known/mcp")) return "mcp";
  return "pagina";
}

export function claveOrigen(pais: string | null | undefined, red: string | null | undefined, ua: string | null | undefined): string {
  const p = limpio(pais ?? "", 2).toUpperCase() || "??";
  const r = limpio(red ?? "", 60) || "?";
  return `${p}\t${r}\t${programaDe(ua)}`;
}

/**
 * Suma un origen con tope: los primeros MAX_ORIGENES_MINUTO van uno por uno; después, cada red junta sus programas en
 * «(other programs)» (hasta MAX_DESBORDES_MINUTO redes más), así un atacante que cambia de programa en cada petición
 * no esconde su red. Lo que ni así cabe va a «(others)».
 */
function sumarOrigen(c: Cubeta, clave: string, n: number) {
  const tamano = Object.keys(c.origenes).length;
  if (clave in c.origenes || tamano < MAX_ORIGENES_MINUTO) {
    c.origenes[clave] = (c.origenes[clave] ?? 0) + n;
    return;
  }
  const [pais, red] = clave.split("\t");
  const desborde = `${pais}\t${red}\t${OTROS_PROGRAMAS}`;
  if (desborde in c.origenes || tamano < MAX_ORIGENES_MINUTO + MAX_DESBORDES_MINUTO) c.origenes[desborde] = (c.origenes[desborde] ?? 0) + n;
  else c.origenes[OTROS] = (c.origenes[OTROS] ?? 0) + n;
}

/** Cuenta una petición en su cubeta. */
export function contar(c: Cubeta, d: DatoPeticion): void {
  c.total++;
  const s = d.status;
  if (s === 429) c.s429++;
  else if (s >= 500) c.s5++;
  else if (s >= 400) c.s4++;
  else if (s >= 300) c.s3++;
  else if (s >= 200) c.s2++;
  if (s === 422) c.rechazos++;
  c[grupoDe(d.ruta)]++;
  if (d.metodo !== "GET" && d.metodo !== "HEAD" && d.metodo !== "OPTIONS") c.escrituras++;
  sumarOrigen(c, claveOrigen(d.pais, d.red, d.ua), 1);
}

const CAMPOS = ["total", "s2", "s3", "s4", "s429", "s5", "api", "mcp", "pagina", "escrituras", "rechazos"] as const;

/** Suma `b` dentro de `a` (mismo minuto). */
export function fusionar(a: Cubeta, b: Cubeta): Cubeta {
  for (const k of CAMPOS) a[k] += b[k];
  for (const [clave, n] of Object.entries(b.origenes)) sumarOrigen(a, clave, n);
  return a;
}

/** Acumulador de un isolate: cuenta en memoria y entrega el lote cuando toca mandarlo al Durable Object. */
export class Acumulador {
  private cubetas = new Map<number, Cubeta>();
  /**
   * null = todavía no cuenta nada. El primer lote también espera 5 s: el reloj arranca con la primera petición (en el
   * ámbito global de Workers, Date.now() no avanza, así que no se toma al crear el isolate).
   */
  ultimoEnvio: number | null;

  constructor(inicio: number | null = null) {
    this.ultimoEnvio = inicio;
  }

  registrar(d: DatoPeticion): void {
    if (!seCuenta(d.ruta, d.status)) return;
    if (this.ultimoEnvio === null) this.ultimoEnvio = d.t;
    const m = minutoDe(d.t);
    let c = this.cubetas.get(m);
    if (!c) this.cubetas.set(m, (c = cubetaVacia(m)));
    contar(c, d);
    // Un isolate que nunca alcanza a mandar no crece sin fin: guarda a lo más 10 minutos.
    if (this.cubetas.size > 10) this.cubetas.delete(Math.min(...this.cubetas.keys()));
  }

  /** ¿Toca mandar? Cada 5 s como máximo, si hay algo. */
  tocaEnviar(ahora: number, cadaMs = CADA_MS): boolean {
    return this.cubetas.size > 0 && ahora - (this.ultimoEnvio ?? ahora) >= cadaMs;
  }

  /** Milisegundos que faltan para poder mandar (0 si ya se puede). */
  faltan(ahora: number, cadaMs = CADA_MS): number {
    return Math.max(0, cadaMs - (ahora - (this.ultimoEnvio ?? ahora)));
  }

  /** Entrega lo acumulado y empieza de cero. */
  tomar(ahora: number): Cubeta[] {
    this.ultimoEnvio = ahora;
    const lote = [...this.cubetas.values()];
    this.cubetas.clear();
    return lote;
  }
}

const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), max) : 0);

/** Valida un lote que llega al Durable Object (solo lo manda el Worker, pero no se confía a ciegas). */
export function validarLote(crudo: unknown, ahora: number): Cubeta[] {
  if (!Array.isArray(crudo)) return [];
  const minimo = minutoDe(ahora) - MINUTOS_GUARDADOS;
  const maximo = minutoDe(ahora) + 1;
  const lote: Cubeta[] = [];
  for (const x of crudo.slice(0, 20)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const m = num(o.m, Number.MAX_SAFE_INTEGER);
    if (m < minimo || m > maximo) continue;
    const c = cubetaVacia(m);
    for (const k of CAMPOS) c[k] = num(o[k], 10_000_000);
    if (o.origenes && typeof o.origenes === "object") {
      for (const [clave, n] of Object.entries(o.origenes as Record<string, unknown>).slice(0, MAX_ORIGENES_MINUTO + MAX_DESBORDES_MINUTO + 1)) {
        if (clave.length <= 120 && clave.split("\t").length === 3) sumarOrigen(c, clave, num(n, 10_000_000));
      }
    }
    lote.push(c);
  }
  return lote;
}

// ───────────────────────── Resumen para el panel ─────────────────────────

export interface Origen {
  pais: string;
  red: string;
  programa: string;
  peticiones: number;
}

export interface ResumenPulso {
  /** Minuto actual (UTC) en ISO. */
  ahora: string;
  /** Últimos 60 minutos, del más viejo al actual (los minutos sin nada van en cero). */
  serie: { t: string; total: number; s429: number; s5: number; s4: number }[];
  /** Promedio por minuto de los últimos 5 minutos (el minuto actual cuenta aunque vaya a medias). */
  por_minuto: { total: number; s429: number; s5: number; s4: number; escrituras: number; rechazos: number; mcp: number };
  /** Quién pide más en los últimos 15 minutos (sin IPs). */
  origenes: Origen[];
  /** Totales de las últimas 24 h (o desde que el contador empezó). */
  dia: { total: number; s429: number; s5: number; s4: number; escrituras: number; rechazos: number; api: number; mcp: number; pagina: number; desde: string | null };
}

const iso = (m: number) => new Date(m * 60_000).toISOString();
const redondo = (n: number) => Math.round(n * 10) / 10;

export function resumir(cubetas: Iterable<Cubeta>, ahora: number): ResumenPulso {
  const mAhora = minutoDe(ahora);
  const porMinuto = new Map<number, Cubeta>();
  for (const c of cubetas) if (c.m > mAhora - MINUTOS_GUARDADOS && c.m <= mAhora) porMinuto.set(c.m, c);

  const serie = [];
  for (let m = mAhora - 59; m <= mAhora; m++) {
    const c = porMinuto.get(m);
    serie.push({ t: iso(m), total: c?.total ?? 0, s429: c?.s429 ?? 0, s5: c?.s5 ?? 0, s4: c?.s4 ?? 0 });
  }

  const cinco = { total: 0, s429: 0, s5: 0, s4: 0, escrituras: 0, rechazos: 0, mcp: 0 };
  const origenes = new Map<string, number>();
  const dia = { total: 0, s429: 0, s5: 0, s4: 0, escrituras: 0, rechazos: 0, api: 0, mcp: 0, pagina: 0 };
  let desde: number | null = null;
  for (const c of porMinuto.values()) {
    if (c.m > mAhora - 5) for (const k of Object.keys(cinco) as (keyof typeof cinco)[]) cinco[k] += c[k];
    if (c.m > mAhora - 15) for (const [k, n] of Object.entries(c.origenes)) origenes.set(k, (origenes.get(k) ?? 0) + n);
    for (const k of Object.keys(dia) as (keyof typeof dia)[]) dia[k] += c[k];
    if (desde === null || c.m < desde) desde = c.m;
  }

  return {
    ahora: iso(mAhora),
    serie,
    por_minuto: Object.fromEntries(Object.entries(cinco).map(([k, v]) => [k, redondo(v / 5)])) as ResumenPulso["por_minuto"],
    origenes: [...origenes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([k, n]) => {
        const [pais, red, programa] = k.split("\t");
        return { pais, red, programa, peticiones: n };
      }),
    dia: { ...dia, desde: desde === null ? null : iso(desde) },
  };
}

// ───────────────────────── Semáforo ─────────────────────────

export type Nivel = "verde" | "amarillo" | "rojo";
export interface Motivo {
  nivel: Exclude<Nivel, "verde">;
  en: string;
  es: string;
}

/**
 * Umbrales por minuto (promedio de los últimos 5). Referencia: la prueba de ataque de Sistemas del 5-nov llegó a
 * ~2,500 peticiones y ~750 frenadas (429) por minuto, y el sitio aguantó. Un día normal anda en 5-15 por minuto.
 */
export const UMBRALES = {
  total: { amarillo: 600, rojo: 2_000 },
  s429: { amarillo: 60, rojo: 500 },
  s5: { amarillo: 3, rojo: 20 },
  rechazos: { amarillo: 30, rojo: 200 },
  pendientes: { amarillo: 50, rojo: 200 },
} as const;

const fmt = (n: number) => n.toLocaleString("en-US");

export function semaforo(r: {
  por_minuto: ResumenPulso["por_minuto"] | null;
  pendientes: number | null;
  contador?: "ok" | "sin_configurar" | "sin_respuesta";
}): { nivel: Nivel; motivos: Motivo[] } {
  const motivos: Motivo[] = [];
  // Si el contador no contesta, «todo en orden» sería mentira: no se sabe.
  if (r.contador === "sin_respuesta") {
    motivos.push({
      nivel: "amarillo",
      en: "The traffic counter isn't answering, so traffic can't be judged right now. Check the Cloudflare dashboard.",
      es: "El contador de tráfico no contesta, así que ahora no se puede juzgar el tráfico. Revisa el panel de Cloudflare.",
    });
  }
  const revisar = (valor: number, u: { amarillo: number; rojo: number }, en: string, es: string) => {
    if (valor >= u.rojo) motivos.push({ nivel: "rojo", en, es });
    else if (valor >= u.amarillo) motivos.push({ nivel: "amarillo", en, es });
  };
  const p = r.por_minuto;
  if (p) {
    revisar(p.total, UMBRALES.total, `${fmt(p.total)} requests per minute: much more than usual.`, `${fmt(p.total)} peticiones por minuto: mucho más de lo normal.`);
    revisar(p.s429, UMBRALES.s429, `${fmt(p.s429)} requests per minute are being slowed down (429): someone is pushing hard.`, `${fmt(p.s429)} peticiones por minuto se están frenando (429): alguien está empujando fuerte.`);
    revisar(p.s5, UMBRALES.s5, `${fmt(p.s5)} server errors per minute (5xx).`, `${fmt(p.s5)} errores del servidor por minuto (5xx).`);
    revisar(p.rechazos, UMBRALES.rechazos, `${fmt(p.rechazos)} texts per minute are being rejected (422): looks like junk or an attack on the forms.`, `${fmt(p.rechazos)} textos por minuto se están rechazando (422): parece basura o un ataque a los formularios.`);
  }
  // Lo mismo si la base no contestó: no se sabe, no es «verde».
  if (r.pendientes === null) {
    motivos.push({
      nivel: "amarillo",
      en: "The database didn't answer, so texts waiting for review can't be counted right now.",
      es: "La base de datos no contestó, así que ahora no se pueden contar los textos en revisión.",
    });
  }
  if (r.pendientes !== null) {
    revisar(r.pendientes, UMBRALES.pendientes, `${fmt(r.pendientes)} texts are waiting for your review.`, `${fmt(r.pendientes)} textos esperan tu revisión.`);
  }
  const nivel: Nivel = motivos.some((m) => m.nivel === "rojo") ? "rojo" : motivos.length ? "amarillo" : "verde";
  return { nivel, motivos };
}
