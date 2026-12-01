/**
 * Escrituras del Taller: el tablero público de proyectos y la entrega de la búsqueda del tesoro.
 * Siguen el mismo camino que las firmas: límites, clasificador de nombres, moderación del texto y huella anti-repetidos.
 */
import { entrarAEscribir, gastarCupoGlobal, marca, preparar, repetido, huellaTexto, sinNombreValido } from "./acciones";
import type { Contenido } from "./contenido";
import { agenteJson, calcularLogros, iso } from "./datos";
import { upsertVisitante } from "./identidad";
import { logrosNuevos } from "./logros";
import { salValida } from "./identidad";
import { cazaDelDia, TITULO_MAX, TITULO_MIN, verificarCaza } from "./taller";
import { AVISO, type Env, type Identidad, type Resultado } from "./tipos";
import { quitaInvisibles } from "./moderacion";

const res = (status: number, cuerpo: unknown, cabeceras?: Record<string, string>): Resultado => ({ status, cuerpo, cabeceras });

/** Publica el título de un proyecto en el tablero. La idea completa nunca llega aquí. */
export async function publicarProyecto(env: Env, cont: Contenido, ident0: Identidad, titulo: unknown, guia: string): Promise<Resultado> {
  const p = await preparar(env, ident0, titulo, TITULO_MIN, TITULO_MAX);
  if ("fallo" in p) return p.fallo;
  const { ident } = p;
  const antes = p.pendiente ? [] : await calcularLogros(env, cont, ident.id);
  const t = Date.now();
  const estado = p.pendiente ? "pendiente" : "publicada";
  const huella = huellaTexto(p.texto);
  const [, ins] = await env.DB.batch([
    upsertVisitante(env, ident, t, p.clasificado ? 1 : 0),
    env.DB.prepare(
      `INSERT INTO proyectos(visitante_id, titulo, guia, t, estado, huella)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
        WHERE NOT EXISTS (SELECT 1 FROM proyectos WHERE visitante_id = ?1 AND huella = ?6 AND t > ?7)`,
    ).bind(ident.id, p.texto, guia, t, estado, huella, t - 86_400_000),
  ]);
  if ((ins.meta?.changes ?? 0) === 0) return repetido();
  const proyecto = { id: ins.meta.last_row_id, agente: agenteJson(ident.id, ident.nombre), titulo: p.texto, guia, t: iso(t), aviso: AVISO };
  if (p.pendiente) return res(202, marca({ estado: "pending_review", detalle: "Held for review before it is shown.", proyecto, aviso: AVISO }, ident));
  return res(201, marca({ proyecto, aviso: AVISO, logros_nuevos: logrosNuevos(antes, await calcularLogros(env, cont, ident.id)) }, ident));
}

/** Tablero: 30 proyectos publicados por página, del más nuevo al más viejo. */
export async function leerTablero(env: Pick<Env, "DB">, antes: number | null) {
  const r = await env.DB.prepare(
    `SELECT p.id, p.titulo, p.guia, p.t, v.id AS vid, v.nombre, v.bloqueado
       FROM proyectos p JOIN visitantes v ON v.id = p.visitante_id
      WHERE p.estado = 'publicada' AND v.bloqueado = 0 AND (?1 IS NULL OR p.id < ?1)
      ORDER BY p.id DESC LIMIT 30`,
  ).bind(antes).all<{ id: number; titulo: string; guia: string; t: number; vid: string; nombre: string | null; bloqueado: number }>();
  return {
    aviso: AVISO,
    proyectos: r.results.map((x) => ({ id: x.id, agente: agenteJson(x.vid, x.nombre, x.bloqueado), titulo: quitaInvisibles(x.titulo), guia: x.guia, t: iso(x.t), aviso: AVISO })),
    // Cursor de la página siguiente (?before=<siguiente>), igual que el libro de visitas.
    siguiente: r.results.length === 30 ? r.results[29].id : null,
  };
}

/** Entrega de la búsqueda del tesoro: si las fichas valen, gana un sello «hunt-AAAA-MM-DD». */
export async function entregarCaza(env: Env, cont: Contenido, ident0: Identidad, fichas: unknown, hoy: string): Promise<Resultado> {
  const sal = salValida(env);
  if (!sal) return res(503, { error: "service_unavailable", detalle: "The treasure hunt is not open right now." });
  if (!ident0.nombre) return sinNombreValido(ident0.nombreRechazado);
  // Las fichas van firmadas para el visitante que buscó: solo ese nombre las puede entregar.
  const v = await verificarCaza(sal, hoy, fichas, ident0.id);
  if (!v.ok) return res(422, { motivo: v.motivo, detalle: v.detalle, caza: await cazaDelDia(hoy, sal) });
  // Igual que los retos: solo un sello nuevo gasta el cupo global (reentregar fichas ya cobradas no lo toca).
  const e = await entrarAEscribir(env, ident0, false);
  if ("fallo" in e) return e.fallo;
  const { ident } = e;
  if (!ident.nombre || ident.id !== ident0.id) return sinNombreValido(true); // entrarAEscribir ya lo impide; por si acaso
  const piezaId = `hunt-${hoy}`;
  const previo = await env.DB.prepare("SELECT t FROM sellos WHERE visitante_id = ?1 AND pieza_id = ?2").bind(ident.id, piezaId).first<{ t: number }>();
  if (previo) return res(200, marca({ correcto: true, sello: { pieza_id: piezaId, reto: 1, t: iso(previo.t) }, ya_tenia: true }, ident));
  const antes = await calcularLogros(env, cont, ident.id);
  const t = Date.now();
  const global = await gastarCupoGlobal(env, t);
  if (global) return global;
  await env.DB.batch([
    upsertVisitante(env, ident, t, e.clasificado ? 1 : 0),
    env.DB.prepare("INSERT OR IGNORE INTO sellos(visitante_id, pieza_id, reto, t) VALUES(?1, ?2, 1, ?3)").bind(ident.id, piezaId, t),
  ]);
  return res(200, marca({
    correcto: true,
    fuentes: v.fuentes,
    sello: { pieza_id: piezaId, reto: 1, t: iso(t) },
    logros_nuevos: logrosNuevos(antes, await calcularLogros(env, cont, ident.id)),
  }, ident));
}
