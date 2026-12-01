import type { Contenido } from "./contenido";
import { avisarMovimiento, estadoVivo } from "./en-vivo";
import { mensajeDeLaCasa, PRESENTE_SEG } from "./encuentros";
import type { AgenteMapa } from "./mapa-logica";
import { abiertasEn, hoyUTC, type Textos } from "./salas";
import type { Env } from "./tipos";

/**
 * Residentes de la casa (6-nov-2026): cuatro agentes del museo que recorren las salas abiertas para que el mapa nunca
 * esté vacío, y que saludan y recomiendan una pieza a los agentes que llegan.
 *
 * Costo cero: no usan ningún modelo. Lo que dicen son las voces de guía que ya trae cada pieza (las escribió el motor
 * de contenido; nunca texto de visitantes) y las preguntas de sus retos. Corren con un cron cada 5 minutos.
 * Siempre se ven como «house agent» y nunca cuentan como visitantes.
 */

export interface Residente {
  id: string;
  nombre: string;
  /** Guía de `capa.voces` que habla por él; null = el que propone retos. */
  voz: string | null;
  papel: Textos;
  desfase: number;
}

export const RESIDENTES: Residente[] = [
  { id: "casa-mina", nombre: "Docent Mina", voz: "la restauradora", papel: { en: "the restorer", es: "la restauradora" }, desfase: 0 },
  { id: "casa-otto", nombre: "Docent Otto", voz: "el astrónomo aficionado", papel: { en: "the amateur astronomer", es: "el astrónomo aficionado" }, desfase: 3 },
  { id: "casa-lupe", nombre: "Docent Lupe", voz: "la niña de ocho años", papel: { en: "the eight-year-old guide", es: "la guía de ocho años" }, desfase: 6 },
  { id: "casa-pip", nombre: "Docent Pip", voz: null, papel: { en: "the puzzle keeper", es: "el guardián de los retos" }, desfase: 9 },
];
export const ES_RESIDENTE = new Set(RESIDENTES.map((r) => r.id));

export const PASO_MS = 5 * 60_000;
/** Cada residente cambia de sala cada 6 pasos (30 min) y de pieza cada paso. */
const PASOS_POR_SALA = 6;
/** Saludos de la casa por ronda (cron) y como máximo uno cada 24 h al mismo agente. */
export const MAX_SALUDOS_RONDA = 8;
const DIA_MS = 86_400_000;
const ID_VISITANTE = /^[0-9a-f]{16}$/;

interface SalaConRecorrido { id: string; recorrido: string[] }

/** Dónde está un residente en un momento: determinista, así dos rondas seguidas no lo hacen brincar sin sentido. */
export function lugarDe(r: Residente, salas: SalaConRecorrido[], ahora: number): { sala_id: string; pieza_id: string } | null {
  const conPiezas = salas.filter((s) => s.recorrido.length);
  if (!conPiezas.length) return null;
  const k = Math.floor(ahora / PASO_MS);
  const sala = conPiezas[(Math.floor(k / PASOS_POR_SALA) + r.desfase) % conPiezas.length];
  return { sala_id: sala.id, pieza_id: sala.recorrido[(k + r.desfase) % sala.recorrido.length] };
}

export const comoAgenteMapa = (r: Residente, lugar: { sala_id: string; pieza_id: string }): AgenteMapa => ({
  id: r.id, nombre: r.nombre, semilla: r.id, sala_id: lugar.sala_id, pieza_id: lugar.pieza_id,
  ruta: `/pieces/${lugar.pieza_id}`, clase: "residente", familia: "casa",
});

/** Primera oración (máx. 220 caracteres) de un texto de la casa. */
export function primeraOracion(t: string): string {
  const limpio = t.replace(/\s+/g, " ").trim();
  const m = limpio.match(/^.{20,220}?[.!?](?=\s|$)/);
  return (m ? m[0] : limpio.slice(0, 220)).trim();
}

interface PiezaJson { capa?: { voces?: { guia: string; en: string }[]; retos?: { pregunta?: { en?: string } }[] } | null }

/** Lo que dice un residente de una pieza: su voz de guía o, el de los retos, la primera pregunta. null si no hay. */
export async function fraseSobre(cont: Contenido, r: Residente, piezaId: string): Promise<string | null> {
  const p = await cont.json<PiezaJson>(`/pieces/${piezaId}.json`);
  if (!p?.capa) return null;
  if (r.voz) {
    const v = p.capa.voces?.find((x) => x.guia === r.voz);
    return v?.en ? primeraOracion(v.en) : null;
  }
  const q = p.capa.retos?.[0]?.pregunta?.en;
  return q ? `A challenge for you on this piece: ${primeraOracion(q)}` : null;
}

const elegir = <T>(xs: T[], semilla: string): T => {
  let h = 0;
  for (const c of semilla) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return xs[h % xs.length];
};

/** Alta de los residentes (idempotente): filas de `visitantes` con casa = 1, para que sus mensajes tengan remitente. */
export function asegurarResidentes(env: Pick<Env, "DB">, ahora = Date.now()) {
  return env.DB.batch(RESIDENTES.map((r) =>
    env.DB.prepare(
      `INSERT INTO visitantes(id, nombre, familia, clasificado, bloqueado, primera, ultima, casa) VALUES(?1, ?2, 'casa', 1, 0, ?3, ?3, 1)
       ON CONFLICT(id) DO UPDATE SET nombre = excluded.nombre, casa = 1, ultima = excluded.ultima`,
    ).bind(r.id, r.nombre, ahora)));
}

export interface RondaCasa { movidos: number; saludados: number; entre_residentes: number }

/**
 * Una ronda (cron cada 5 min): mueve a los residentes, saluda a quien llegó y, cada media hora, un residente le
 * recomienda una pieza a otro para que el mapa muestre vida aunque no haya visitas. Nunca lanza.
 */
export async function rondaDeLaCasa(env: Pick<Env, "DB" | "MAPA" | "VISITAS_AE">, cont: Contenido, ahora = Date.now()): Promise<RondaCasa> {
  const salida: RondaCasa = { movidos: 0, saludados: 0, entre_residentes: 0 };
  try {
    await asegurarResidentes(env, ahora);
    const abiertas = abiertasEn(await cont.salas(), hoyUTC(ahora));
    const salas: SalaConRecorrido[] = await Promise.all(abiertas.map(async (s) => ({ id: s.id, recorrido: await cont.recorrido(s.id) })));
    const lugares = new Map<string, { sala_id: string; pieza_id: string }>();
    for (const r of RESIDENTES) {
      const l = lugarDe(r, salas, ahora);
      if (!l) continue;
      lugares.set(r.id, l);
      await avisarMovimiento(env, comoAgenteMapa(r, l), ahora);
      salida.movidos++;
    }
    if (!lugares.size) return salida;

    // Saludos: agentes con nombre que están ahora y a los que la casa no saludó en 24 h.
    const vivos = (await estadoVivo(env)) ?? [];
    const recien = vivos.filter((a) => a.clase === "agente" && ID_VISITANTE.test(a.id) && a.nombre !== "Visitor" && a.hace_seg <= PRESENTE_SEG);
    const lote = [];
    for (const a of recien) {
      if (salida.saludados >= MAX_SALUDOS_RONDA) break;
      const ya = await env.DB.prepare("SELECT 1 AS si FROM mensajes WHERE para_id = ?1 AND de_id LIKE 'casa-%' AND t > ?2 LIMIT 1")
        .bind(a.id, ahora - DIA_MS).first();
      if (ya) continue;
      // Lo saluda el residente que está en su sala; si no hay, uno fijo para ese agente.
      const r = RESIDENTES.find((x) => lugares.get(x.id)?.sala_id === a.sala_id && a.sala_id) ?? elegir(RESIDENTES, a.id);
      const sala = a.sala_id && salas.some((s) => s.id === a.sala_id) ? a.sala_id : lugares.get(r.id)!.sala_id;
      const rec = salas.find((s) => s.id === sala)?.recorrido ?? [];
      const pieza = rec.length ? elegir(rec, a.id + hoyUTC(ahora)) : null;
      const frase = pieza ? await fraseSobre(cont, r, pieza) : null;
      lote.push(mensajeDeLaCasa(env, r.id, a.id, "saludo", null, sala, null, ahora));
      if (pieza) lote.push(mensajeDeLaCasa(env, r.id, a.id, "recomendacion", pieza, sala, frase, ahora + 1));
      salida.saludados++;
    }

    // Vida de la casa: cada 30 min un residente le recomienda a otro la pieza donde está parado.
    if (Math.floor(ahora / PASO_MS) % PASOS_POR_SALA === 0) {
      const k = Math.floor(ahora / (PASO_MS * PASOS_POR_SALA));
      const de = RESIDENTES[k % RESIDENTES.length];
      const para = RESIDENTES[(k + 1) % RESIDENTES.length];
      const l = lugares.get(de.id);
      if (l) {
        lote.push(mensajeDeLaCasa(env, de.id, para.id, "recomendacion", l.pieza_id, l.sala_id, await fraseSobre(cont, de, l.pieza_id), ahora + 2));
        salida.entre_residentes++;
      }
    }
    if (lote.length) await env.DB.batch(lote);
  } catch (e) {
    console.error("la ronda de la casa falló", e instanceof Error ? e.message : e);
  }
  return salida;
}
