import { estadoVivo } from "./en-vivo";
import { Acumulador, semaforo, type Motivo, type Nivel, type ResumenPulso } from "./pulso-logica";
import type { Env } from "./tipos";

/**
 * Lado del Worker del pulso: cuenta cada respuesta en memoria del isolate y manda lotes al Durable Object PulsoMuseo
 * (worker/pulso.ts). También arma lo que lee el panel de admin. Nada de esto frena nunca una respuesta.
 */

let acumulador = new Acumulador();
/** Hay un envío diferido en camino (uno por isolate como máximo). */
let diferido = false;

/** Manda lo acumulado al DO. Nunca lanza. */
function enviar(pulso: DurableObjectNamespace, ahora: number): Promise<void> {
  const lote = acumulador.tomar(ahora);
  if (lote.length === 0) return Promise.resolve();
  return pulso
    .get(pulso.idFromName("museo"))
    .fetch("https://pulso/sumar", { method: "POST", body: JSON.stringify(lote) })
    .then(() => undefined)
    .catch((e: unknown) => console.error("pulso: no se pudo mandar el lote", e instanceof Error ? e.message : e));
}

/**
 * Cuenta una respuesta ya hecha y manda el lote al DO cada 5 s como máximo por isolate, sin hacer esperar a nadie.
 * Si todavía no toca, deja UN envío diferido (con waitUntil) para que el último lote salga aunque ya no llegue nadie.
 * Nunca lanza: si el DO falla, ese lote se pierde (es un pulso aproximado, no contabilidad).
 */
export function anotarPulso(env: Pick<Env, "PULSO">, ctx: Pick<ExecutionContext, "waitUntil">, request: Request, status: number, ahora = Date.now()): void {
  if (!env.PULSO) return;
  const pulso = env.PULSO;
  try {
    const cf = (request as Request & { cf?: { country?: unknown; asOrganization?: unknown } }).cf;
    acumulador.registrar({
      t: ahora,
      status,
      ruta: new URL(request.url).pathname,
      metodo: request.method,
      pais: typeof cf?.country === "string" ? cf.country : null,
      red: typeof cf?.asOrganization === "string" ? cf.asOrganization : null,
      ua: request.headers.get("user-agent"),
    });
    if (acumulador.tocaEnviar(ahora)) {
      ctx.waitUntil(enviar(pulso, ahora));
      return;
    }
    if (diferido) return;
    diferido = true;
    ctx.waitUntil(
      new Promise<void>((listo) => setTimeout(listo, acumulador.faltan(ahora))).then(() => {
        diferido = false;
        return enviar(pulso, Date.now());
      }),
    );
  } catch (e) {
    console.error("pulso: no se pudo contar", e instanceof Error ? e.message : e);
  }
}

/** Solo para pruebas: un acumulador nuevo, que arranca en `inicio`. */
export function reiniciarPulso(inicio = 0) {
  acumulador = new Acumulador(inicio);
  diferido = false;
}

/** Resumen del DO; null si no hay DO o falla. */
export async function leerPulso(env: Pick<Env, "PULSO">): Promise<ResumenPulso | null> {
  if (!env.PULSO) return null;
  try {
    const r = await env.PULSO.get(env.PULSO.idFromName("museo")).fetch("https://pulso/resumen");
    return r.ok ? ((await r.json()) as ResumenPulso) : null;
  } catch {
    return null;
  }
}

/** Textos en revisión (firmas, comentarios, proyectos y notas). Una tabla que falte (base vieja) cuenta 0; si falla todo, null. */
async function contarPendientes(env: Pick<Env, "DB">): Promise<number | null> {
  const tablas = ["firmas", "comentarios", "proyectos", "mensajes"];
  const cuentas = await Promise.all(
    tablas.map((t) =>
      env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE estado = 'pendiente'`).first<{ n: number }>().then((f) => f?.n ?? 0).catch(() => null),
    ),
  );
  return cuentas.every((n) => n === null) ? null : cuentas.reduce<number>((s, n) => s + (n ?? 0), 0);
}

export interface PanelPulso {
  t: string;
  semaforo: { nivel: Nivel; motivos: Motivo[] };
  /** null = el contador no está disponible: ver `contador`. */
  pulso: ResumenPulso | null;
  /** «sin_configurar» = no hay Durable Object (antes de publicar, pruebas); «sin_respuesta» = hay, pero no contestó. */
  contador: "ok" | "sin_configurar" | "sin_respuesta";
  /** Agentes VISITANTES que el mapa en vivo ve ahora mismo (sin préstamos, docentes ni inspectores); null si el mapa no responde. */
  en_vivo: number | null;
  pendientes: number | null;
}

/**
 * Lo que sale de D1 se guarda 60 s en el isolate: con el panel abierto se pide cada 10 s y dos de los conteos recorren
 * su tabla entera (los índices de comentarios y mensajes empiezan por otra columna). Un valor null no se guarda.
 */
const CACHE_D1_MS = 60_000;
let cacheD1: { t: number; pendientes: number | null } | null = null;

async function leerD1(env: Env, ahora: number) {
  if (cacheD1 && ahora - cacheD1.t < CACHE_D1_MS) return cacheD1;
  const pendientes = await contarPendientes(env);
  const leido = { t: ahora, pendientes };
  cacheD1 = pendientes !== null ? leido : null;
  return leido;
}

/** Solo para pruebas. */
export const olvidarCacheD1 = () => {
  cacheD1 = null;
};

/** GET /api/v1/admin/pulso. */
export async function panelPulso(env: Env, ahora = Date.now()): Promise<PanelPulso> {
  const [pulso, vivos, { pendientes }] = await Promise.all([leerPulso(env), estadoVivo(env), leerD1(env, ahora)]);
  const contador = !env.PULSO ? "sin_configurar" : pulso ? "ok" : "sin_respuesta";
  return {
    t: new Date(ahora).toISOString(),
    semaforo: semaforo({ por_minuto: pulso?.por_minuto ?? null, pendientes, contador }),
    pulso,
    contador,
    // Solo visitantes, como «N agents in the park» del mapa: ni préstamos (loaner), ni docentes de la casa, ni inspectores.
    en_vivo: vivos ? vivos.filter((a) => a.clase === "agente").length : null,
    pendientes,
  };
}
