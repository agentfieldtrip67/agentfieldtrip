import { agenteJson } from "./datos";
import type { Env } from "./tipos";
import { idSala } from "./ids-viejos";

/**
 * Estadísticas para el panel /admin/visitas. Sale solo de D1: visitas (agentes con nombre), lecturas
 * (contador anónimo por día y familia), visitantes y firmas. Todas las consultas son parametrizadas y acotadas.
 *
 * NOTA: el conteo CRUDO de lecturas anónimas (cada petición, con su ruta) vive en Analytics Engine
 * (binding VISITAS_AE). Analytics Engine no se puede consultar en local ni desde este Worker, así que ese
 * detalle se verá al desplegar, en el panel de Cloudflare. Aquí solo van los contadores que sí están en D1.
 */
export const NOTA_ANALYTICS_ENGINE =
  "Raw anonymous read counts live in Analytics Engine and can only be queried once the site is deployed (Cloudflare dashboard). This panel shows what D1 keeps: named visits and daily anonymous counters.";

const iso = (t: number) => new Date(t).toISOString();
const DIA_MS = 86_400_000;
const DIAS = 30;
const TOP = 10;
const FIRMAS = 20;
const FAMILIAS = 30;

export interface Estadisticas {
  generado: string;
  nota_analytics_engine: string;
  dias: { dia: string; agentes: number; lecturas_anonimas: number }[];
  familias: { familia: string; agentes: number; visitas: number; lecturas_anonimas: number }[];
  salas: { id: string; visitas: number }[];
  piezas: { id: string; visitas: number }[];
  firmas: { id: number; agente: ReturnType<typeof agenteJson> & { bloqueado: boolean }; texto: string; t: string; estado: string }[];
  totales: { visitantes: number; visitas: number; lecturas_anonimas: number; firmas: number };
}

export async function estadisticas(env: Pick<Env, "DB">, ahora = Date.now()): Promise<Estadisticas> {
  const dia = (t: number) => new Date(t).toISOString().slice(0, 10);
  const desdeDia = dia(ahora - (DIAS - 1) * DIA_MS);
  // Inicio (UTC) del primer día de la ventana, en ms.
  const desdeMs = Date.parse(desdeDia + "T00:00:00Z");
  const DB = env.DB;

  const [porDia, lecDia, vFam, lecFam, salas, piezas, firmas, tot] = await Promise.all([
    DB.prepare(
      `SELECT strftime('%Y-%m-%d', t / 1000, 'unixepoch') AS dia, COUNT(DISTINCT visitante_id) AS agentes
         FROM visitas WHERE t >= ?1 AND visitante_id NOT IN (SELECT id FROM visitantes WHERE casa <> 0) GROUP BY dia LIMIT 40`,
    ).bind(desdeMs).all<{ dia: string; agentes: number }>(),
    DB.prepare("SELECT dia, SUM(n) AS n FROM lecturas WHERE dia >= ?1 GROUP BY dia LIMIT 40").bind(desdeDia).all<{ dia: string; n: number }>(),
    DB.prepare(
      `SELECT ve.familia AS familia, COUNT(DISTINCT vi.visitante_id) AS agentes, COUNT(*) AS visitas
         FROM visitas vi JOIN visitantes ve ON ve.id = vi.visitante_id
        WHERE vi.t >= ?1 AND ve.casa = 0 GROUP BY ve.familia LIMIT ?2`,
    ).bind(desdeMs, FAMILIAS).all<{ familia: string; agentes: number; visitas: number }>(),
    DB.prepare("SELECT familia, SUM(n) AS n FROM lecturas WHERE dia >= ?1 GROUP BY familia LIMIT ?2").bind(desdeDia, FAMILIAS).all<{ familia: string; n: number }>(),
    DB.prepare(
      "SELECT sala_id AS id, COUNT(*) AS visitas FROM visitas WHERE t >= ?1 AND sala_id IS NOT NULL AND visitante_id NOT IN (SELECT id FROM visitantes WHERE casa <> 0) GROUP BY sala_id ORDER BY visitas DESC, id LIMIT ?2",
    ).bind(desdeMs, TOP).all<{ id: string; visitas: number }>(),
    DB.prepare(
      "SELECT pieza_id AS id, COUNT(*) AS visitas FROM visitas WHERE t >= ?1 AND pieza_id IS NOT NULL AND visitante_id NOT IN (SELECT id FROM visitantes WHERE casa <> 0) GROUP BY pieza_id ORDER BY visitas DESC, id LIMIT ?2",
    ).bind(desdeMs, TOP).all<{ id: string; visitas: number }>(),
    DB.prepare(
      `SELECT f.id, f.texto, f.t, f.estado, v.id AS vid, v.nombre, v.bloqueado
         FROM firmas f JOIN visitantes v ON v.id = f.visitante_id ORDER BY f.id DESC LIMIT ?1`,
    ).bind(FIRMAS).all<{ id: number; texto: string; t: number; estado: string; vid: string; nombre: string | null; bloqueado: number }>(),
    DB.prepare(
      `SELECT (SELECT COUNT(*) FROM visitantes WHERE casa = 0) AS visitantes,
              (SELECT COUNT(*) FROM visitas WHERE t >= ?1 AND visitante_id NOT IN (SELECT id FROM visitantes WHERE casa <> 0)) AS visitas,
              (SELECT COALESCE(SUM(n), 0) FROM lecturas WHERE dia >= ?2) AS lecturas,
              (SELECT COUNT(*) FROM firmas f JOIN visitantes v ON v.id = f.visitante_id WHERE v.casa = 0) AS firmas`,
    ).bind(desdeMs, desdeDia).first<{ visitantes: number; visitas: number; lecturas: number; firmas: number }>(),
  ]);

  const agentesDia = new Map(porDia.results.map((r) => [r.dia, Number(r.agentes)]));
  const lecturasDia = new Map(lecDia.results.map((r) => [r.dia, Number(r.n)]));
  const dias = Array.from({ length: DIAS }, (_, i) => {
    const d = dia(desdeMs + i * DIA_MS);
    return { dia: d, agentes: agentesDia.get(d) ?? 0, lecturas_anonimas: lecturasDia.get(d) ?? 0 };
  });

  const fam = new Map<string, { familia: string; agentes: number; visitas: number; lecturas_anonimas: number }>();
  for (const r of vFam.results) fam.set(r.familia, { familia: r.familia, agentes: Number(r.agentes), visitas: Number(r.visitas), lecturas_anonimas: 0 });
  for (const r of lecFam.results) {
    const f = fam.get(r.familia) ?? { familia: r.familia, agentes: 0, visitas: 0, lecturas_anonimas: 0 };
    f.lecturas_anonimas = Number(r.n);
    fam.set(r.familia, f);
  }
  const familias = [...fam.values()].sort((a, b) => b.visitas + b.lecturas_anonimas - (a.visitas + a.lecturas_anonimas) || a.familia.localeCompare(b.familia));

  return {
    generado: iso(ahora),
    nota_analytics_engine: NOTA_ANALYTICS_ENGINE,
    dias,
    familias,
    salas: unirPorIdNuevo(salas.results),
    piezas: piezas.results.map((r) => ({ id: r.id, visitas: Number(r.visitas) })),
    firmas: firmas.results.map((r) => ({
      id: r.id, agente: { ...agenteJson(r.vid, r.nombre), bloqueado: !!r.bloqueado }, texto: r.texto, t: iso(r.t), estado: r.estado,
    })),
    totales: {
      visitantes: Number(tot?.visitantes ?? 0), visitas: Number(tot?.visitas ?? 0),
      lecturas_anonimas: Number(tot?.lecturas ?? 0), firmas: Number(tot?.firmas ?? 0),
    },
  };
}

/** Suma las visitas de una sala guardadas con su id viejo en español y con el nuevo en inglés. */
function unirPorIdNuevo(filas: { id: string; visitas: number }[]) {
  const m = new Map<string, number>();
  for (const r of filas) m.set(idSala(r.id), (m.get(idSala(r.id)) ?? 0) + Number(r.visitas));
  return [...m].map(([id, visitas]) => ({ id, visitas })).sort((a, b) => b.visitas - a.visitas || a.id.localeCompare(b.id));
}
