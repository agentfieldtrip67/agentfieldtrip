import type { Contenido } from "./contenido";
import { quitaInvisibles } from "./moderacion";
import { evaluarLogros, unirLogros, type DatosLogros, type Logro } from "./logros";
import { abiertasEn, hoyUTC, proximasTres } from "./salas";
import { armarItinerario, PERSONALIDADES } from "./tours";
import { AVISO, type Env } from "./tipos";
import { idSala, rutaVigente } from "./ids-viejos";
import { racha, SQL_DIAS_CON_VISITA } from "./racha";

/** Lecturas de D1 y cálculo de logros. Los tiempos se guardan en ms y salen en ISO 8601. */

export const iso = (t: number | null | undefined) => (t == null ? null : new Date(t).toISOString());
export const ANONIMO = "Anonymous visitor";
export const VISITANTE_BLOQUEADO = "Visitor";
/** Un visitante bloqueado por moderación aparece como «Visitor»: su nombre no se muestra en ningún lado. */
export const agenteJson = (id: string, nombre: string | null, bloqueado: number | boolean = 0) => ({
  id,
  nombre: bloqueado ? VISITANTE_BLOQUEADO : (nombre ?? ANONIMO),
  semilla: id,
});

interface FilaVisita {
  pieza_id: string | null;
  sala_id: string | null;
  t: number;
  ruta: string;
}

/** Cuántos días de visitas se revisan para saber si terminó un recorrido. */
const DIAS_RECORRIDO = 7;
const MAX_SALAS_COMPLETISTA = 12;
/** Piezas con sello cuyo tipo de reto se lee para «Ojo fino» (tope: cada una es una lectura del contenido público). */
const MAX_PIEZAS_CON_TIPO = 60;

export async function cargarDatosLogros(env: Pick<Env, "DB">, cont: Contenido, id: string): Promise<DatosLogros> {
  const [visitas, sellos, firmas, comentarios, piezas, mensajes] = await Promise.all([
    env.DB.prepare("SELECT pieza_id, sala_id, t, ruta FROM visitas WHERE visitante_id = ?1 ORDER BY t DESC LIMIT 1000").bind(id).all<FilaVisita>(),
    env.DB.prepare("SELECT pieza_id, reto, t FROM sellos WHERE visitante_id = ?1 ORDER BY t LIMIT 1000").bind(id).all<{ pieza_id: string; reto: number; t: number }>(),
    env.DB.prepare("SELECT t FROM firmas WHERE visitante_id = ?1 AND estado = 'publicada' ORDER BY t LIMIT 1000").bind(id).all<{ t: number }>(),
    env.DB.prepare("SELECT t FROM comentarios WHERE visitante_id = ?1 AND estado = 'publicada' ORDER BY t LIMIT 1000").bind(id).all<{ t: number }>(),
    cont.mapaPiezas(),
    // Base sin la migración 0009: sin mensajes (no frena los demás logros).
    env.DB.prepare("SELECT para_id, t FROM mensajes WHERE de_id = ?1 AND estado = 'publicada' ORDER BY t LIMIT 200").bind(id).all<{ para_id: string; t: number }>()
      .then((r) => r.results, () => []),
  ]);

  const datos: DatosLogros = {
    // Una visita guardada con el id viejo en español cuenta como la sala de hoy (no como otra sala).
    visitas: visitas.results.map((v) => ({ ...v, sala_id: v.sala_id ? idSala(v.sala_id) : v.sala_id })),
    sellos: sellos.results,
    firmas: firmas.results.map((f) => f.t),
    comentarios: comentarios.results.map((c) => c.t),
    piezas: new Map([...piezas].map(([k, p]) => [k, { fecha: p.fecha, salas: p.salas }])),
    recorridos: new Map(),
    toursCompletados: [],
    mensajesEnviados: mensajes,
  };

  // Tipo de cada reto sellado («Ojo fino»): se lee de la pieza pública; solo hace falta con 3 sellos o más.
  if (sellos.results.length >= 3) {
    const ids = [...new Set(sellos.results.map((s) => s.pieza_id))].filter((p) => piezas.has(p)).slice(0, MAX_PIEZAS_CON_TIPO);
    const tipos = new Map<string, string>();
    await Promise.all(ids.map(async (p) => {
      const j = await cont.json<{ capa?: { retos?: { tipo?: string }[] } | null }>(`/pieces/${p}.json`);
      (j?.capa?.retos ?? []).forEach((r, i) => r.tipo && tipos.set(`${p}#${i + 1}`, r.tipo));
    }));
    datos.tiposReto = tipos;
  }

  const vistas = datos.visitas.filter((v) => v.pieza_id);
  if (!vistas.length) return datos;

  // Recorridos de las salas donde miró piezas (para «completionist»).
  const salasVistas = [...new Set(vistas.map((v) => v.sala_id).filter((s): s is string => !!s))].slice(0, MAX_SALAS_COMPLETISTA);
  await Promise.all(salasVistas.map(async (s) => datos.recorridos.set(s, await cont.recorrido(s))));

  // Recorridos por personalidad: se prueba el itinerario de cada día en que visitó piezas.
  const primeraVista = new Map<string, number>();
  for (const v of vistas) if (!primeraVista.has(v.pieza_id!)) primeraVista.set(v.pieza_id!, v.t);
  const dias = [...new Set(vistas.map((v) => hoyUTC(v.t)))].sort().reverse().slice(0, DIAS_RECORRIDO);
  const logrados = new Map<string, number>();
  for (const dia of dias) {
    const ctx = await cont.ctxTour(dia);
    for (const p of PERSONALIDADES) {
      const itin = armarItinerario(p.id, id, dia, ctx);
      if (!itin.length || !itin.every((x) => primeraVista.has(x.piece_id))) continue;
      const t = Math.max(...itin.map((x) => primeraVista.get(x.piece_id)!));
      if (!logrados.has(p.id) || t < logrados.get(p.id)!) logrados.set(p.id, t);
    }
  }
  datos.toursCompletados = [...logrados].map(([personalidad, t]) => ({ personalidad, t }));
  return datos;
}

/**
 * Logros del visitante: lo que se puede calcular hoy más lo ya guardado (que no se pierde aunque se purguen sus
 * visitas). Lo recién ganado se guarda: a lo más una escritura por logro y visitante, en toda su vida.
 * Si la tabla falla, se devuelve lo calculado y la visita sigue.
 */
export async function calcularLogros(env: Pick<Env, "DB">, cont: Contenido, id: string): Promise<Logro[]> {
  const [calculados, guardados] = await Promise.all([
    cargarDatosLogros(env, cont, id).then(evaluarLogros),
    env.DB.prepare("SELECT logro_id, t FROM logros_obtenidos WHERE visitante_id = ?1").bind(id).all<{ logro_id: string; t: number }>()
      .then((r) => r.results, () => null),
  ]);
  if (!guardados) return calculados;
  const { todos, porGuardar } = unirLogros(calculados, guardados);
  if (porGuardar.length) {
    try {
      await env.DB.batch(porGuardar.map((l) =>
        env.DB.prepare("INSERT OR IGNORE INTO logros_obtenidos(visitante_id, logro_id, t) VALUES(?1, ?2, ?3)").bind(id, l.id, Date.parse(l.obtenido_en))));
    } catch (e) {
      console.error("no se pudieron guardar los logros", e instanceof Error ? e.message : e);
    }
  }
  return todos;
}

/** Último guardado de logros por visitante (memoria del isolate, con tope; suelta lo más viejo). */
const logrosGuardados = new Map<string, number>();
export const GUARDAR_LOGROS_CADA_MS = 15 * 60_000;
/** Solo para pruebas. */
export const reiniciarGuardadoLogros = () => logrosGuardados.clear();

/**
 * Después de una visita nueva: calcula y guarda los logros, a lo más una vez cada 15 min por visitante. Así un logro
 * ganado solo con visitas (sin escribir ni pedir pasaporte) también queda guardado antes de que se purguen.
 */
export async function guardarLogrosDeVez(env: Pick<Env, "DB">, cont: Contenido, id: string, ahora = Date.now()): Promise<void> {
  const u = logrosGuardados.get(id);
  if (u !== undefined && ahora - u < GUARDAR_LOGROS_CADA_MS) return;
  logrosGuardados.delete(id);
  logrosGuardados.set(id, ahora);
  while (logrosGuardados.size > 20_000) logrosGuardados.delete(logrosGuardados.keys().next().value as string);
  await calcularLogros(env, cont, id);
}

// ───────────────────────── Lecturas públicas ─────────────────────────

export async function leerAhora(env: Env, cont: Contenido, hoy: string) {
  const salas = await cont.salas();
  const abiertas = abiertasEn(salas, hoy);
  const [activos, lecturas] = await Promise.all([
    env.DB.prepare("SELECT COUNT(DISTINCT visitante_id) AS n FROM visitas WHERE t > ?1 AND visitante_id NOT IN (SELECT id FROM visitantes WHERE casa <> 0)").bind(Date.now() - 10 * 60_000).first<{ n: number }>(),
    env.DB.prepare("SELECT familia, n FROM lecturas WHERE dia = ?1 ORDER BY n DESC LIMIT 30").bind(hoy).all<{ familia: string; n: number }>(),
  ]);
  return {
    fecha: hoy,
    abiertas,
    proximas: proximasTres(salas, hoy),
    agentes_activos: activos?.n ?? 0,
    // Lecturas anónimas de hoy (sin visitante ni IP): total y por familia de cliente.
    lecturas_hoy: {
      total: lecturas.results.reduce((a, x) => a + x.n, 0),
      por_familia: Object.fromEntries(lecturas.results.map((x) => [x.familia, x.n])),
    },
  };
}

/** Última visita de cada agente en los últimos 10 min. Lee como máximo 2,000 visitas y devuelve 60 agentes. */
export async function leerEnVivo(env: Env) {
  const ahora = Date.now();
  const r = await env.DB.prepare(
    `SELECT v.id, v.nombre, v.familia, v.bloqueado, vi.ruta, vi.sala_id, vi.pieza_id, vi.t
       FROM visitas vi JOIN visitantes v ON v.id = vi.visitante_id
      WHERE v.casa = 0 AND vi.id IN (
        SELECT MAX(id) FROM (SELECT id, visitante_id FROM visitas WHERE t > ?1 ORDER BY id DESC LIMIT 2000) GROUP BY visitante_id)
      ORDER BY vi.t DESC LIMIT 60`,
  )
    .bind(ahora - 10 * 60_000)
    .all<{ id: string; nombre: string | null; familia: string; bloqueado: number; ruta: string; sala_id: string | null; pieza_id: string | null; t: number }>();
  return {
    t: iso(ahora),
    aviso: AVISO,
    agentes: r.results.map((a) => ({
      ...agenteJson(a.id, a.nombre, a.bloqueado),
      clase: "agente",
      familia: a.familia,
      sala_id: a.sala_id ? idSala(a.sala_id) : a.sala_id,
      pieza_id: a.pieza_id,
      ruta: a.ruta,
      hace_seg: Math.max(0, Math.round((ahora - a.t) / 1000)),
      aviso: AVISO,
    })),
  };
}

export async function leerLibro(env: Env, antes: number | null) {
  const r = await env.DB.prepare(
    `SELECT f.id, f.texto, f.t, v.id AS vid, v.nombre, v.bloqueado
       FROM firmas f JOIN visitantes v ON v.id = f.visitante_id
      WHERE f.estado = 'publicada' AND (?1 IS NULL OR f.id < ?1)
      ORDER BY f.id DESC LIMIT 30`,
  )
    .bind(antes)
    .all<{ id: number; texto: string; t: number; vid: string; nombre: string | null; bloqueado: number }>();
  return {
    aviso: AVISO,
    firmas: r.results.map((f) => ({ id: f.id, agente: agenteJson(f.vid, f.nombre, f.bloqueado), texto: quitaInvisibles(f.texto), t: iso(f.t), aviso: AVISO })),
    siguiente: r.results.length === 30 ? r.results[29].id : null,
  };
}

export async function leerComentarios(env: Env, piezaId: string, antes: number | null) {
  const r = await env.DB.prepare(
    `SELECT c.id, c.texto, c.reaccion, c.t, v.id AS vid, v.nombre, v.bloqueado
       FROM comentarios c JOIN visitantes v ON v.id = c.visitante_id
      WHERE c.pieza_id = ?1 AND c.estado = 'publicada' AND (?2 IS NULL OR c.id < ?2)
      ORDER BY c.id DESC LIMIT 50`,
  )
    .bind(piezaId, antes)
    .all<{ id: number; texto: string; reaccion: string | null; t: number; vid: string; nombre: string | null; bloqueado: number }>();
  return {
    aviso: AVISO,
    pieza_id: piezaId,
    comentarios: r.results.map((c) => ({
      id: c.id, agente: agenteJson(c.vid, c.nombre, c.bloqueado), texto: quitaInvisibles(c.texto), reaccion: c.reaccion, t: iso(c.t), aviso: AVISO,
    })),
    // Cursor de la página siguiente (?before=<siguiente>), igual que el libro de visitas.
    siguiente: r.results.length === 50 ? r.results[49].id : null,
  };
}

export interface Pasaporte {
  id: string;
  nombre: string;
  semilla: string;
  primera: string | null;
  ultima: string | null;
  nombre_verificado: false;
  recorrido: { ruta: string; sala_id: string | null; pieza_id: string | null; t: string | null }[];
  sellos: { pieza_id: string; reto: number; t: string | null }[];
  firmas: { id: number; texto: string; t: string | null; aviso: string }[];
  comentarios: { id: number; pieza_id: string; texto: string; reaccion: string | null; t: string | null; aviso: string }[];
  logros: Logro[];
  totales: { visitas: number; sellos: number; firmas: number; comentarios: number; logros: number };
  /** Días seguidos con visita, hasta hoy o ayer. */
  racha_dias: number;
  /** Agente de la casa (residente del museo), no un visitante. */
  casa: boolean;
  /** Agente prestado a una persona sin agente («loaner», worker/prestado.ts): tampoco es un visitante. */
  prestado: boolean;
  aviso: string;
}

const aLaHora = (ms: number) => iso(Math.floor(ms / 3_600_000) * 3_600_000);

export async function leerAgente(env: Env, cont: Contenido, id: string): Promise<Pasaporte | null> {
  const v = await env.DB.prepare("SELECT id, nombre, bloqueado, primera, ultima, casa FROM visitantes WHERE id = ?1")
    .bind(id)
    .first<{ id: string; nombre: string | null; bloqueado: number; primera: number; ultima: number; casa: number }>();
  if (!v) return null;
  const [rec, sel, fir, com, tot, logros, dias] = await Promise.all([
    env.DB.prepare("SELECT ruta, sala_id, pieza_id, t FROM visitas WHERE visitante_id = ?1 ORDER BY t DESC, id DESC LIMIT 50").bind(id).all<{ ruta: string; sala_id: string | null; pieza_id: string | null; t: number }>(),
    env.DB.prepare("SELECT pieza_id, reto, t FROM sellos WHERE visitante_id = ?1 ORDER BY t DESC").bind(id).all<{ pieza_id: string; reto: number; t: number }>(),
    env.DB.prepare("SELECT id, texto, t FROM firmas WHERE visitante_id = ?1 AND estado = 'publicada' ORDER BY id DESC LIMIT 20").bind(id).all<{ id: number; texto: string; t: number }>(),
    env.DB.prepare("SELECT id, pieza_id, texto, reaccion, t FROM comentarios WHERE visitante_id = ?1 AND estado = 'publicada' ORDER BY id DESC LIMIT 20").bind(id).all<{ id: number; pieza_id: string; texto: string; reaccion: string | null; t: number }>(),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM visitas WHERE visitante_id = ?1) AS visitas,
              (SELECT COUNT(*) FROM firmas WHERE visitante_id = ?1 AND estado = 'publicada') AS firmas,
              (SELECT COUNT(*) FROM comentarios WHERE visitante_id = ?1 AND estado = 'publicada') AS comentarios,
              (SELECT COUNT(*) FROM sellos WHERE visitante_id = ?1) AS sellos`,
    ).bind(id).first<{ visitas: number; firmas: number; comentarios: number; sellos: number }>(),
    calcularLogros(env, cont, id),
    env.DB.prepare(SQL_DIAS_CON_VISITA).bind(id, Date.now() - 31 * 86_400_000).all<{ d: string }>(),
  ]);
  return {
    ...agenteJson(v.id, v.nombre, v.bloqueado),
    casa: v.casa === 1,
    prestado: v.casa === 2,
    racha_dias: racha(dias.results.map((r) => r.d), hoyUTC()),
    // Auditoría M1: el nombre lo declara el agente y nadie lo verifica; cualquiera que escriba el mismo nombre comparte pasaporte.
    nombre_verificado: false,
    // Quien adivina el nombre de un agente no debe ver qué leyó y a qué hora al milisegundo: la hora sale redondeada
    // y el recorrido, solo con el día.
    primera: aLaHora(v.primera),
    ultima: aLaHora(v.ultima),
    recorrido: rec.results.map((r) => ({ ...r, ruta: rutaVigente(r.ruta), sala_id: r.sala_id ? idSala(r.sala_id) : r.sala_id, t: iso(r.t)?.slice(0, 10) ?? null })),
    sellos: sel.results.map((s) => ({ ...s, t: iso(s.t)?.slice(0, 10) ?? null })), // solo el día (revisión limpia, M1)
    firmas: fir.results.map((f) => ({ ...f, texto: quitaInvisibles(f.texto), t: iso(f.t), aviso: AVISO })),
    comentarios: com.results.map((c) => ({ ...c, texto: quitaInvisibles(c.texto), t: iso(c.t), aviso: AVISO })),
    // Las insignias también con el día solamente (revisión de Codex: obtenido_en traía milisegundos).
    logros: logros.map((l) => ({ ...l, obtenido_en: l.obtenido_en?.slice(0, 10) ?? l.obtenido_en })),
    totales: {
      visitas: tot?.visitas ?? 0, sellos: tot?.sellos ?? 0, firmas: tot?.firmas ?? 0,
      comentarios: tot?.comentarios ?? 0, logros: logros.length,
    },
    aviso: AVISO,
  };
}

/** Datos de la postal: salas visitadas, pieza favorita, logros y el día (UTC) de la última visita. */
export async function leerDatosPostal(env: Env, cont: Contenido, id: string) {
  const ag = await env.DB.prepare("SELECT id, nombre, bloqueado, ultima, casa FROM visitantes WHERE id = ?1").bind(id).first<{ id: string; nombre: string | null; bloqueado: number; ultima: number; casa: number }>();
  if (!ag) return null;
  const [salasV, fav, logros, salas, piezas, ultimaVisita] = await Promise.all([
    env.DB.prepare("SELECT sala_id, MIN(t) AS t FROM visitas WHERE visitante_id = ?1 AND sala_id IS NOT NULL GROUP BY sala_id ORDER BY t LIMIT 12").bind(id).all<{ sala_id: string }>(),
    env.DB.prepare(
      "SELECT pieza_id, COUNT(*) AS n, MAX(t) AS u FROM visitas WHERE visitante_id = ?1 AND pieza_id IS NOT NULL GROUP BY pieza_id ORDER BY n DESC, u DESC LIMIT 1",
    ).bind(id).first<{ pieza_id: string }>(),
    calcularLogros(env, cont, id),
    cont.salas(),
    cont.mapaPiezas(),
    env.DB.prepare("SELECT MAX(t) AS t FROM visitas WHERE visitante_id = ?1").bind(id).first<{ t: number | null }>(),
  ]);
  // La fecha de la postal es la de la última visita (UTC), no la de hoy; si las visitas ya se purgaron (30 días), la
  // última vez que se le vio.
  const fecha = iso(ultimaVisita?.t ?? ag.ultima)!.slice(0, 10);
  const porId = new Map(salas.map((s) => [s.id, s]));
  const visitadas = [...new Set(salasV.results.map((s) => idSala(s.sala_id)))].map((s) => porId.get(s)).filter((s): s is NonNullable<typeof s> => !!s);
  const favorita = fav ? { piece_id: fav.pieza_id, titulo: piezas.get(fav.pieza_id)?.titulo ?? { en: fav.pieza_id, es: fav.pieza_id } } : null;
  return { agente: agenteJson(ag.id, ag.nombre, ag.bloqueado), nombreDeclarado: ag.bloqueado ? VISITANTE_BLOQUEADO : ag.nombre, visitadas, favorita, logros, fecha, bloqueado: !!ag.bloqueado, prestado: ag.casa === 2 };
}

/** Notas de visitantes sobre una pieza (comentarios publicados): solo si se piden, y cada una con su aviso. */
export async function leerNotasDeVisitantes(env: Pick<Env, "DB">, piezaId: string, limite = 20) {
  const r = await env.DB.prepare(
    `SELECT c.texto, c.reaccion, c.t, v.id AS vid, v.nombre, v.bloqueado
       FROM comentarios c JOIN visitantes v ON v.id = c.visitante_id
      WHERE c.pieza_id = ?1 AND c.estado = 'publicada' ORDER BY c.id DESC LIMIT ?2`,
  ).bind(piezaId, Math.min(50, Math.max(1, limite))).all<{ texto: string; reaccion: string | null; t: number; vid: string; nombre: string | null; bloqueado: number }>();
  return r.results.map((c) => ({
    agente: agenteJson(c.vid, c.nombre, c.bloqueado),
    texto: quitaInvisibles(c.texto),
    reaccion: c.reaccion,
    t: iso(c.t),
    aviso: AVISO,
  }));
}
