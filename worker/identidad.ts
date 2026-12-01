import { agenteDeActividad, avisarMovimiento, escribirAE } from "./en-vivo";
import { esperaSinContar, frenoCon, limiteIp } from "./limites";
import { clasificarOpenAI, esTokenMalo, esqueleto, moderar } from "./moderacion";
import type { Env, Identidad } from "./tipos";

export const NOMBRE_MAX = 40;
/** Altas de visitantes nuevos: por huella de IP (memoria) y en total (D1), por minuto. */
export const ALTAS_POR_IP_MINUTO = 10;
export const ALTAS_GLOBALES_MINUTO = 600;
/** Visitas registradas por visitante: lo demás se sirve pero no se guarda. */
export const VISITAS_POR_MINUTO = 30;
export const VISITAS_POR_DIA = 1000;
/** Una sal más corta que esto se trata como ausente. */
export const SAL_MINIMA = 32;
const DEDUPE_VISITA_MS = 60_000;

/** Familias de agente reconocibles por el User-Agent, en orden de prueba. */
const FAMILIAS: [string, RegExp][] = [
  ["Claude-SearchBot", /claude-searchbot/i],
  ["ClaudeBot", /claudebot/i],
  ["Claude-User", /claude-user/i],
  ["GPTBot", /gptbot/i],
  ["ChatGPT-User", /chatgpt-user/i],
  ["OAI-SearchBot", /oai-searchbot/i],
  ["Perplexity-User", /perplexity-user/i],
  ["PerplexityBot", /perplexity/i],
  ["OAI-AdsBot", /oai-adsbot/i],
  ["Google-Extended", /google-extended/i],
  ["Googlebot", /googlebot/i],
  ["Bingbot", /bingbot/i],
  ["Applebot", /applebot/i],
  ["Bytespider", /bytespider/i],
  ["CCBot", /ccbot/i],
  ["Amazonbot", /amazonbot/i],
  ["meta-externalagent", /meta-externalagent/i],
  ["curl", /^curl\//i],
  ["python-requests", /python-requests/i],
  ["httpx", /httpx/i],
  ["node-fetch", /node-fetch|^node$|undici/i],
  ["Go-http-client", /go-http-client/i],
  ["axios", /axios/i],
  ["Wget", /wget/i],
];

export function familiaUA(ua: string | null | undefined): string {
  const s = ua ?? "";
  return FAMILIAS.find(([, re]) => re.test(s))?.[0] ?? "otro";
}

const RE_NAVEGADOR = /\b(?:mozilla|chrome|safari|firefox|edg|opera|webkit)\b/i;

/**
 * Nombre normalizado para sacar el id: esqueleto (NFKC, sin acentos, minúsculas, alfabetos parecidos
 * pasados a latino) y espacios simples. «Сlaude» con С cirílica y «Claude» dan el mismo id.
 */
export function normalizarNombre(n: string): string {
  return esqueleto(n).replace(/\s+/g, " ").trim();
}

let avisoSal = false;
/** La sal solo vale si tiene 32 caracteres o más; si no, se trata como ausente (y se dice una vez en el log). */
export function salValida(env: Pick<Env, "HUELLA_SAL">): string | undefined {
  const sal = env.HUELLA_SAL;
  if (sal && sal.length >= SAL_MINIMA) return sal;
  if (!avisoSal) {
    avisoSal = true;
    console.error(`HUELLA_SAL ${sal ? `es demasiado corta (${sal.length} < ${SAL_MINIMA})` : "no está definida"}: sin anónimos y las escrituras responden 503.`);
  }
  return undefined;
}

/**
 * Lo que se cuenta como «la misma conexión» para los límites: IPv6 por prefijo /64 (un cliente suele tener un /64 entero
 * y cambiar de dirección dentro de él es gratis) e IPv4 completa. La IP no se guarda; esto solo alimenta la huella con sal.
 */
export function prefijoIp(ip: string): string {
  const v4 = ip.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (v4) return v4[1];
  if (!ip.includes(":")) return ip;
  const [cabeza, cola = ""] = ip.split("::");
  const izq = cabeza ? cabeza.split(":") : [];
  const der = cola ? cola.split(":") : [];
  const grupos = ip.includes("::") ? [...izq, ...Array(Math.max(0, 8 - izq.length - der.length)).fill("0"), ...der] : izq;
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "").toLowerCase()).join(":") + "::/64";
}

/** IPv6 por /48 (auditoría M6: una VPS con un /48 tenía 65,536 huellas /64). Para IPv4 no aplica: null. */
export function prefijo48(ip: string): string | null {
  const p = prefijoIp(ip);
  if (!p.endsWith("::/64")) return null;
  return p.split(":").slice(0, 3).join(":") + "::/48";
}

export async function sha256hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Web Bot Auth: la cabecera Signature-Agent dice quién firma la petición (p. ej. "https://chatgpt.com"). Aquí NO se
 * verifica la firma criptográfica, así que el valor es texto del cliente: pasa por la MISMA moderación que cualquier
 * nombre (enlaces y dominios incluidos). Si no pasa, no hay nombre: la petición sigue contando como familia
 * «web-bot-auth», sin nombre.
 */
export function agenteFirmado(request: Request): string | null {
  const crudo = request.headers.get("signature-agent");
  if (!crudo) return null;
  return limpiarNombre(crudo.trim().replace(/^"+|"+$/g, "")).nombre;
}

/** Limpia un nombre declarado. `rechazado` es true si mandó algo y no pasó la moderación. */
export function limpiarNombre(crudo: string | null | undefined): { nombre: string | null; rechazado: boolean } {
  if (!crudo || !crudo.trim()) return { nombre: null, rechazado: false };
  const recortado = [...crudo.trim()].slice(0, NOMBRE_MAX).join("");
  // Un nombre es una etiqueta, no código: nada de marcado ni llaves (los sitios que lo muestren no tienen que adivinar).
  if (/[<>`{}\\]/.test(recortado)) return { nombre: null, rechazado: true };
  const r = moderar(recortado, { min: 1, max: NOMBRE_MAX });
  if (!r.ok || nombreReservado(r.texto) || groseriaPegada(r.texto)) return { nombre: null, rechazado: true };
  return { nombre: r.texto, rechazado: false };
}

/**
 * Nombres que se hacen pasar por el museo o por quien hace los modelos (auditoría M1: cualquiera podía firmar como
 * «Curator» o «Anthropic Staff»). Los nombres de agente comunes («Claude», «GPT») sí se permiten: son autodeclarados
 * y el museo lo dice en el pasaporte.
 */
// Revisión limpia: buscar dentro del texto pegado bloqueaba «Elf King» («fking»), «Nguyen Phuc» o «Claude (Anthropic)»
// y se evadía con «Curat0r». Ahora el nombre se parte en palabras (también CamelCase y guiones), se leen los números
// como letras (0→o, 1→i, 3→e, 4→a, 5→s, 7→t) y se revisa palabra por palabra.
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };
export function palabrasDeNombre(n: string): string[] {
  const separado = n.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return esqueleto(separado.replace(/[013457@$]/g, (c) => LEET[c] ?? c))
    .split(/[^a-z]+/)
    .filter(Boolean);
}
// Roles del museo: siempre reservados. Empresas de IA: solo junto a un rol («Anthropic Staff», «OpenAI_Team»); el nombre
// solo es una descripción legítima («Claude (Anthropic)», «Codex by OpenAI»).
// «docent»: así se llaman los residentes de la casa (worker/residentes.ts); nadie puede declararse uno.
const ROL_MUSEO = (p: string) => /^(?:curat(?:or|ors|ora|oras)|curador(?:a|es|as)?|admin\w*|moderat(?:or|ors)|moderador(?:a|es|as)?|docents?|docentes?)$/.test(p);
const EMPRESAS = new Set(["anthropic", "openai", "deepmind", "google", "museum", "museo"]);
const ROLES = new Set(["staff", "team", "official", "oficial", "support", "soporte", "employee", "equipo", "personal", "admin", "crew"]);
export const nombreReservado = (n: string) => {
  const ps = palabrasDeNombre(n);
  const junto = ps.join("");
  if (junto.includes("agentfieldtrip") || ps.some(ROL_MUSEO)) return true;
  // «TheCurator» o «curatorbot» pegados en minúsculas: «curator» y «curador» no aparecen dentro de nombres reales.
  if (/curator|curador/.test(junto)) return true;
  // Los docentes de la casa (worker/residentes.ts): «Docentmina», «D.o.c.e.n.t Mina», «Mina (house guide)».
  if (/docent|houseguide|housedocent|houseagent|museumguide/.test(junto)) return true;
  // La empresa puede venir partida por CamelCase («OpenAI» → «open ai»): se busca en el nombre junto.
  return [...EMPRESAS].some((e) => junto.includes(e) && (ps.some((p) => ROLES.has(p)) || [...ROLES].some((r) => junto.includes(e + r) || junto.includes(r + e))));
};

/**
 * Groserías en un nombre, aunque vengan pegadas («LuisFukingDaniel»). El nombre se parte en trozos (CamelCase, dígitos,
 * guiones, guion bajo, espacios; palabrasDeNombre) y cada trozo se compara entero con las variantes comunes. «fuck» y
 * «phuck» solo cuentan como prefijo del trozo, o «fuking»/«fcking» dentro de uno largo («luisfukingdaniel»); nada de
 * buscar sílabas sueltas, que rechazaba a «Fukuoka», «Fukinuki», «Cockburn» o «Scunthorpe».
 */
const GROSERIAS_NOMBRE = new Set([
  "fuk", "fuking", "fukin", "fking", "fkin", "fck", "fcking", "fckin", "fuc", "fucin", "fucing", "fvck", "fvcking", "phuck",
  "phucking", "phuckin", "fucking", "fuckin", "motherfucker", "pendejo", "pendeja", "chingada", "chingado", "chingadera",
]);
const DENTRO_DE_TROZO = ["fuck", "fvck", "phuck", "fuking", "fcking", "fvcking"];
// Cada trozo también pasa por la revisión de palabras exactas y prefijos de moderacion.ts (esTokenMalo): «JuanNiggerPerez»,
// «LuisPutoDaniel», «PepeCabronazo». Las palabras que salieron de la lista exacta en T1 («nudes», «cum»...) siguen permitidas.
const trozoMalo = (p: string) => GROSERIAS_NOMBRE.has(p) || DENTRO_DE_TROZO.some((g) => p.includes(g)) || esTokenMalo(p);
// Dos lecturas: los dígitos como letras («Fuk1ng») y como separadores («Juan2Fking3Perez»).
export const groseriaPegada = (n: string) =>
  palabrasDeNombre(n).some(trozoMalo) || palabrasDeNombre(n.replace(/[0-9]/g, " ")).some(trozoMalo);

/** Nombre declarado, en orden: cabecera, ?agent=, cuerpo. */
export function nombreDeclarado(request: Request, nombreCuerpo?: unknown): { nombre: string | null; rechazado: boolean } {
  const url = new URL(request.url);
  const crudo =
    request.headers.get("x-agent-name") || url.searchParams.get("agent") || (typeof nombreCuerpo === "string" ? nombreCuerpo : "");
  const r = limpiarNombre(crudo);
  // Sin nombre declarado, el dominio de Signature-Agent (Web Bot Auth) hace de nombre.
  if (!r.nombre && !r.rechazado) return { nombre: agenteFirmado(request), rechazado: false };
  return r;
}

export async function identidadDeNombre(nombre: string | null): Promise<Pick<Identidad, "id" | "nombre" | "semilla">> {
  const id = nombre ? (await sha256hex("n:" + normalizarNombre(nombre))).slice(0, 16) : "";
  return { id, nombre, semilla: id };
}

export async function resolverIdentidad(env: Pick<Env, "HUELLA_SAL">, request: Request, nombreCuerpo?: unknown): Promise<Identidad> {
  const { nombre, rechazado } = nombreDeclarado(request, nombreCuerpo);
  // «web-bot-auth» solo si Cloudflare verificó al bot; una cabecera Signature-Agent sola la puede mandar cualquiera (deuda).
  const verificado = !!(request as Request & { cf?: { verifiedBotCategory?: string } }).cf?.verifiedBotCategory;
  const familia = request.headers.has("signature-agent") && verificado ? "web-bot-auth" : familiaUA(request.headers.get("user-agent"));
  const sal = salValida(env);
  // Sin sal, un id anónimo permitiría recuperar la IP probando direcciones: no se crean anónimos.
  if (!sal) {
    const n = await identidadDeNombre(nombre);
    return { ...n, familia, anonimo: !nombre, ipHuella: "", idAnonimo: "", nombreRechazado: rechazado, sinSal: true };
  }
  const ip = prefijoIp(request.headers.get("cf-connecting-ip") ?? "0.0.0.0");
  const ipHuella = (await sha256hex(`ip:${ip}:${sal}`)).slice(0, 16);
  const p48 = prefijo48(request.headers.get("cf-connecting-ip") ?? "");
  const ipHuella48 = p48 ? (await sha256hex(`ip:${p48}:${sal}`)).slice(0, 16) : undefined;
  const fecha = new Date().toISOString().slice(0, 10);
  const idAnonimo = (await sha256hex(`a:${familia}:${ip}:${sal}:${fecha}`)).slice(0, 16);
  if (nombre) {
    const { id } = await identidadDeNombre(nombre);
    return { id, nombre, semilla: id, familia, anonimo: false, ipHuella, ipHuella48, idAnonimo, nombreRechazado: false, sinSal: false };
  }
  return { id: idAnonimo, nombre: null, semilla: idAnonimo, familia, anonimo: true, ipHuella, ipHuella48, idAnonimo, nombreRechazado: rechazado, sinSal: false };
}

/** La misma persona, pero anónima (cuando el nombre no pasa el clasificador). */
export const comoAnonimo = (i: Identidad): Identidad => ({
  ...i, id: i.idAnonimo, nombre: null, semilla: i.idAnonimo, anonimo: true, nombreRechazado: true,
});

/** Se registra la visita solo si parece agente: nombre declarado o un cliente que no es un navegador común. */
export function esAgente(ident: Pick<Identidad, "nombre" | "familia">, ua: string | null | undefined): boolean {
  if (ident.nombre) return true;
  if (ident.familia !== "otro") return true;
  return !RE_NAVEGADOR.test(ua ?? "");
}

/** Sentencia que crea o actualiza al visitante. La IP no entra aquí. `clasificado` = 1 cuando el nombre ya pasó el clasificador (o no hay uno). */
export function upsertVisitante(env: Pick<Env, "DB">, ident: Identidad, t: number, clasificado = 1) {
  return env.DB.prepare(
    `INSERT INTO visitantes(id, nombre, familia, clasificado, primera, ultima) VALUES(?1, ?2, ?3, ?5, ?4, ?4)
     ON CONFLICT(id) DO UPDATE SET ultima = excluded.ultima, nombre = COALESCE(excluded.nombre, visitantes.nombre),
       clasificado = MAX(visitantes.clasificado, excluded.clasificado)`,
  ).bind(ident.id, ident.nombre, ident.familia, t, clasificado);
}

export interface FilaVisitante {
  bloqueado: number;
  clasificado: number;
}

/** Una sola lectura dice si existe y con qué banderas (bloqueado, clasificado). */
export async function estadoVisitante(env: Pick<Env, "DB">, id: string): Promise<FilaVisitante | null> {
  return env.DB.prepare("SELECT bloqueado, clasificado FROM visitantes WHERE id = ?1").bind(id).first<FilaVisitante>();
}

export async function existeVisitante(env: Pick<Env, "DB">, id: string): Promise<boolean> {
  return !!(await estadoVisitante(env, id));
}

/**
 * Dar de alta un visitante nuevo cuenta como escritura: límite por huella de IP (memoria) y, solo para nombres que
 * ya pasaron la moderación, un tope global por minuto (D1, un solo statement condicional). Los que ya existen pasan sin costo.
 */
export async function altaPermitida(env: Pick<Env, "DB" | "RL_ALTA">, ident: Identidad, ahora = Date.now(), existe?: boolean): Promise<boolean> {
  if (!ident.id) return false;
  if (existe ?? (await existeVisitante(env, ident.id))) return true;
  // Un agente nuevo lee varias páginas seguidas y cada lectura llega antes de que su fila exista: sin esto, cada una
  // gastaba un alta y bastaban dos o tres agentes para llenar el cupo de la conexión. Un alta ya concedida en el
  // último minuto no se vuelve a cobrar (solo las concedidas: una rechazada no abre la puerta a las siguientes).
  if (esperaSinContar(ident.id, ahora, 1, "alta-concedida")) return true;
  // Por huella en el binding (en memoria se repartía entre isolates: `?agent=<al azar>` llenaba el tope global; M6).
  if (env.RL_ALTA) {
    if (!(await env.RL_ALTA.limit({ key: "alta:" + ident.ipHuella })).success) return false;
    if (ident.ipHuella48 && !(await env.RL_ALTA.limit({ key: "alta48:" + ident.ipHuella48 })).success) return false;
  } else if (limiteIp(ident.ipHuella, ahora, ALTAS_POR_IP_MINUTO, "alta")) return false;
  if (ident.nombre) {
    // Los anónimos no gastan el tope global de nombres.
    const r = await env.DB.prepare(
      `INSERT INTO escrituras(clave, t) SELECT 'g:altas', ?1
        WHERE (SELECT COUNT(*) FROM escrituras WHERE clave = 'g:altas' AND t > ?2) < ?3`,
    ).bind(ahora, ahora - 60_000, ALTAS_GLOBALES_MINUTO).run();
    if ((r.meta?.changes ?? 0) === 0) return false;
  }
  limiteIp(ident.id, ahora, 1, "alta-concedida"); // se anota la concedida (memoria del isolate, 60 s)
  return true;
}

// ───────────────────────── Clasificador de nombres ─────────────────────────

const cacheNombres = new Map<string, { v: "malo" | "error"; hasta: number }>();
const TTL_MALO_MS = 3_600_000;
const TTL_ERROR_MS = 300_000;
export const reiniciarCacheNombres = () => cacheNombres.clear();
/** El clasificador ya marcó este id de nombre hace poco (memoria del isolate). Solo lee. */
export const nombreMarcadoPorClasificador = (id: string): boolean => {
  const hit = cacheNombres.get(id);
  return !!hit && hit.v === "malo" && hit.hasta > Date.now();
};

export interface Veredicto {
  ident: Identidad;
  /** El nombre ya pasó el clasificador (o no hay clasificador). Si es false, no se muestra. */
  clasificado: boolean;
}

/**
 * Clasifica el nombre SOLO cuando hace falta: hay OPENAI_API_KEY, el visitante es nuevo (y ya pasó altaPermitida)
 * o existe sin clasificar. El veredicto limpio se guarda en D1 (`clasificado`); los negativos y los errores se
 * recuerdan en memoria para no reclasificar en cada lectura.
 */
export async function verificarNombre(env: Pick<Env, "DB" | "OPENAI_API_KEY">, ident: Identidad, fila: FilaVisitante | null): Promise<Veredicto> {
  if (!ident.nombre || !env.OPENAI_API_KEY || ident.sinSal) return { ident, clasificado: true };
  if (fila?.clasificado) return { ident, clasificado: true };
  if (fila?.bloqueado) return { ident, clasificado: false };
  const hit = cacheNombres.get(ident.id);
  // Falla cerrada: un nombre marcado o que no se pudo clasificar no se publica; sale como anónimo hasta reintentar.
  if (hit && hit.hasta > Date.now()) return { ident: comoAnonimo(ident), clasificado: hit.v === "malo" };
  const v = await clasificarOpenAI(ident.nombre, env.OPENAI_API_KEY);
  if (v === "limpio") return { ident, clasificado: true };
  cacheNombres.set(ident.id, { v: v === "marcado" ? "malo" : "error", hasta: Date.now() + (v === "marcado" ? TTL_MALO_MS : TTL_ERROR_MS) });
  if (cacheNombres.size > 5000) for (const [k, x] of cacheNombres) if (x.hasta < Date.now()) cacheNombres.delete(k);
  while (cacheNombres.size > 10_000) cacheNombres.delete(cacheNombres.keys().next().value as string);
  if (v === "marcado") {
    // Un nombre marcado que ya tenía fila queda bloqueado (se muestra como «Visitor»).
    if (fila) await env.DB.prepare("UPDATE visitantes SET bloqueado = 1 WHERE id = ?1").bind(ident.id).run();
    return { ident: comoAnonimo(ident), clasificado: true };
  }
  // Error del clasificador: anónimo por ahora (se reintenta cuando venza la caché de errores).
  return { ident: comoAnonimo(ident), clasificado: false };
}

export interface ResultadoVisita {
  /** Se guardó una visita nueva en D1. */
  registrada: boolean;
  /** El nombre no debe mostrarse (bloqueado, o aún sin clasificar): sale como «Visitor». */
  oculto: boolean;
  /** La identidad con la que se registró (anónima si el clasificador rechazó el nombre). */
  ident: Identidad;
}

/**
 * Registra una visita sin frenar nada. Máximo una por visitante+ruta cada 60 s, 30 por minuto y 1,000 por día por
 * visitante (lo demás no se guarda: la página se sirve igual). Los visitantes nuevos pasan por el límite de altas y,
 * si hay clasificador, por él. Nunca falla hacia afuera.
 */
export async function registrarVisita(
  env: Pick<Env, "DB" | "OPENAI_API_KEY" | "RL_ALTA">,
  ident: Identidad,
  ruta: string,
  salaId: string | null,
  piezaId: string | null,
  t = Date.now(),
): Promise<ResultadoVisita> {
  const nada = { registrada: false, oculto: true, ident };
  if (!ident.id) return nada;
  // Primer filtro en memoria, ANTES de D1: la misma visita repetida en el minuto o un visitante que ya llenó su cupo
  // por minuto no gastan ni una consulta. D1 vuelve a revisar ambas cosas (otro isolate pudo haberla contado).
  if (!frenoVisitas.pasa(ident.id, `${ruta}|${salaId ?? ""}|${piezaId ?? ""}`, t)) return nada;
  try {
    const fila = await estadoVisitante(env, ident.id);
    if (!(await altaPermitida(env, ident, t, !!fila))) return nada;
    const v = await verificarNombre(env, ident, fila);
    if (v.ident.id !== ident.id) return { ...nada, ident: v.ident }; // nombre rechazado: la visita no se guarda con ese nombre
    const [, ins] = await env.DB.batch([
      upsertVisitante(env, ident, t, v.clasificado ? 1 : 0),
      env.DB.prepare(
        `INSERT INTO visitas(visitante_id, ruta, sala_id, pieza_id, t)
         SELECT ?1, ?2, ?3, ?4, ?5
          WHERE NOT EXISTS (SELECT 1 FROM visitas WHERE visitante_id = ?1 AND ruta = ?2 AND sala_id IS ?3 AND pieza_id IS ?4 AND t > ?6)
            AND (SELECT COUNT(*) FROM visitas WHERE visitante_id = ?1 AND t > ?6) < ?7
            AND (SELECT COUNT(*) FROM visitas WHERE visitante_id = ?1 AND t > ?8) < ?9`,
      ).bind(ident.id, ruta, salaId, piezaId, t, t - DEDUPE_VISITA_MS, VISITAS_POR_MINUTO, t - 86_400_000, VISITAS_POR_DIA),
    ]);
    const oculto = !!fila?.bloqueado || !v.clasificado;
    return { registrada: (ins.meta?.changes ?? 0) > 0, oculto, ident };
  } catch (e) {
    console.error("no se pudo registrar la visita", e instanceof Error ? e.message : e);
    return nada;
  }
}

/**
 * Freno en memoria de las visitas con nombre, antes de D1: la misma visita repetida en 60 s y el cupo por minuto de
 * cada visitante. Ventanas fijas de 60 s y mapas con tope de tamaño que sueltan lo más viejo primero (orden de
 * inserción): llenarlos con nombres inventados cuesta O(1) por petición, nunca un recorrido completo. Lo que se suelta
 * solo pierde el atajo; D1 vuelve a revisar las dos cosas.
 */
export class FrenoVisitas {
  private vistas = new Map<string, number>();
  private cupos = new Map<string, { desde: number; n: number }>();
  constructor(private max = 20_000, private porMinuto = VISITAS_POR_MINUTO) {}

  pasa(id: string, recurso: string, t: number): boolean {
    const k = `${id}|${recurso}`;
    const vista = this.vistas.get(k);
    if (vista !== undefined && t - vista < DEDUPE_VISITA_MS) return false;
    let c = this.cupos.get(id);
    if (!c || t - c.desde >= 60_000) c = { desde: t, n: 0 };
    if (c.n >= this.porMinuto) return false;
    c.n++;
    this.poner(this.cupos, id, c);
    this.poner(this.vistas, k, t);
    return true;
  }

  private poner<V>(m: Map<string, V>, k: string, v: V) {
    m.delete(k); // vuelve al final: lo más reciente queda al último
    m.set(k, v);
    while (m.size > this.max) m.delete(m.keys().next().value as string);
  }

  get tamano() {
    return this.vistas.size + this.cupos.size;
  }
}
const frenoVisitas = new FrenoVisitas();
/** Solo para pruebas. */
export const reiniciarFrenoVisitas = () => {
  frenoVisitas["vistas"].clear();
  frenoVisitas["cupos"].clear();
};

/** Lecturas anónimas que esperan en la memoria del isolate antes de ir a D1, por «día|familia». */
const lecturasPendientes = new Map<string, number>();
let lecturasEnEspera = 0;
let ultimaDescarga = 0;
/** Se descarga a D1 cada 30 s o cada 200 lecturas, lo que llegue primero: una escritura por tanda, no por lectura. */
export const DESCARGA_LECTURAS_MS = 30_000;
export const DESCARGA_LECTURAS_N = 200;
/** Solo para pruebas. */
export const reiniciarLecturas = () => {
  lecturasPendientes.clear();
  lecturasEnEspera = 0;
  ultimaDescarga = 0;
};

/**
 * Lectores anónimos (solo GET, sin nombre): no se crea un «visitante» por IP ni una fila en `visitas`. Se lleva un
 * contador agregado por día y familia. Las lecturas se juntan en memoria y van a D1 por tandas (antes era un UPSERT
 * por lectura sobre la misma fila: con tráfico viral, la fila más disputada de la base). Si el isolate muere con
 * lecturas en espera, esas se pierden del contador; Analytics Engine conserva el registro crudo de todas.
 * Nunca falla hacia afuera.
 */
export async function contarLectura(env: Pick<Env, "DB">, familia: string, ahora = Date.now()): Promise<void> {
  const k = `${new Date(ahora).toISOString().slice(0, 10)}|${familia.slice(0, 40)}`;
  lecturasPendientes.set(k, (lecturasPendientes.get(k) ?? 0) + 1);
  lecturasEnEspera++;
  if (ahora - ultimaDescarga < DESCARGA_LECTURAS_MS && lecturasEnEspera < DESCARGA_LECTURAS_N) return;
  await vaciarLecturas(env, ahora);
}

/** Manda a D1 las lecturas en espera (un statement por día/familia, todos en un solo lote). */
export async function vaciarLecturas(env: Pick<Env, "DB">, ahora = Date.now()): Promise<void> {
  ultimaDescarga = ahora;
  if (!lecturasPendientes.size) return;
  const lote = [...lecturasPendientes];
  lecturasPendientes.clear();
  lecturasEnEspera = 0;
  try {
    await env.DB.batch(
      lote.map(([k, n]) => {
        const [dia, familia] = [k.slice(0, 10), k.slice(11)];
        return env.DB.prepare(
          `INSERT INTO lecturas(dia, familia, n) VALUES(?1, ?2, ?3) ON CONFLICT(dia, familia) DO UPDATE SET n = n + ?3`,
        ).bind(dia, familia, n);
      }),
    );
  } catch (e) {
    console.error("no se pudo contar la lectura", e instanceof Error ? e.message : e);
  }
}

/** Visita con pasaporte (quien se nombra) o lectura anónima agregada (quien no). */
export async function registrarActividad(
  env: Pick<Env, "DB" | "VISITAS_AE" | "MAPA" | "OPENAI_API_KEY" | "RL_LECTURA">,
  ident: Identidad, ruta: string, salaId: string | null, piezaId: string | null,
  /** Se llama con el id cuando se guardó una visita nueva (p. ej. para guardar los logros ganados). */
  alRegistrar?: (id: string) => Promise<void>,
): Promise<void> {
  // 1. Registro crudo en Analytics Engine: toda lectura, con o sin nombre, sin IPs.
  escribirAE(env, ident.familia, ruta, salaId, piezaId, !!ident.nombre);
  // 2. D1: pasaporte (recorrido) solo de quien se nombra; los anónimos suman a un contador por familia y día.
  let quien = ident;
  let oculto = false;
  if (ident.nombre) {
    const r = await registrarVisita(env, ident, ruta, salaId, piezaId);
    if (r.ident.id !== ident.id) {
      // El clasificador rechazó el nombre: cuenta como lector anónimo.
      quien = r.ident;
      await contarLectura(env, ident.familia);
    } else if (!r.registrada) {
      return; // sin visita nueva no hay movimiento que difundir
    } else {
      oculto = r.oculto;
      if (alRegistrar) await alRegistrar(ident.id).catch(() => undefined);
    }
  } else {
    await contarLectura(env, ident.familia);
  }
  // 3. Mapa en vivo: el agente con nombre (o «Visitor» si está oculto), o el inspector de su familia. Las lecturas
  // anónimas mueven el único Durable Object: con freno por huella; pasado el freno, la lectura cuenta pero no se difunde (M5).
  // Para todos, con o sin nombre (revisión de Codex: alternar nombres ya registrados se saltaba el freno).
  if (await frenoCon(env.RL_LECTURA, "mapa:" + (ident.ipHuella || "sin-sal"), 30, "mapa")) return;
  await avisarMovimiento(env, agenteDeActividad(quien, ruta, salaId, piezaId, oculto));
}
