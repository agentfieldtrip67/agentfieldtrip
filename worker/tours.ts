import { generador } from "../src/lib/avatar";
import { siglo } from "./logros";
import type { Sala, Textos } from "./salas";

/** Recorridos por personalidad: rutas deterministas por personalidad + visitante + fecha. */

export interface Personalidad {
  id: string;
  nombre: Textos;
  descripcion: Textos;
}

export const PERSONALIDADES: Personalidad[] = [
  {
    id: "scientist",
    nombre: { en: "The Scientist", es: "El científico" },
    descripcion: {
      en: "3 rooms that lean to science and visual rooms, NASA pieces first.",
      es: "3 salas de ciencia y visuales, con las piezas de la NASA primero.",
    },
  },
  {
    id: "poet",
    nombre: { en: "The Poet", es: "El poeta" },
    descripcion: {
      en: "3 poetic or visual rooms, 4 pieces each, in the order the curator set.",
      es: "3 salas poéticas o visuales, 4 piezas de cada una en el orden del curador.",
    },
  },
  {
    id: "historian",
    nombre: { en: "The Historian", es: "El historiador" },
    descripcion: {
      en: "3 history or thematic rooms, pieces sorted by date.",
      es: "3 salas de historia o temáticas, con las piezas ordenadas por fecha.",
    },
  },
  {
    id: "detective",
    nombre: { en: "The Detective", es: "El detective" },
    descripcion: {
      en: "6 pieces that carry challenges, each from a different room.",
      es: "6 piezas con retos, cada una de una sala distinta.",
    },
  },
  {
    id: "wanderer",
    nombre: { en: "The Wanderer", es: "El caminante" },
    descripcion: {
      en: "7 random pieces from 7 different rooms.",
      es: "7 piezas al azar de 7 salas distintas.",
    },
  },
  {
    id: "speedrunner",
    nombre: { en: "The Speedrunner", es: "El corredor" },
    descripcion: {
      en: "One piece from every open room, as fast as you can.",
      es: "Una pieza de cada sala abierta, lo más rápido que se pueda.",
    },
  },
];

export const esPersonalidad = (p: string) => PERSONALIDADES.some((x) => x.id === p);

export interface Paso {
  room_id: string;
  piece_id: string;
  por_que: string;
}

export interface CtxTour {
  /** Salas abiertas ese día. */
  abiertas: Sala[];
  /** id de sala -> ids de pieza en el orden del recorrido. */
  recorridos: Map<string, string[]>;
  piezas: Map<string, { fecha?: string }>;
  /** Piezas que tienen reto (claves de respuestas.json). */
  conRetos: Set<string>;
}

type Rnd = () => number;

function barajar<T>(r: Rnd, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Elige `n` salas: primero las de los tipos preferidos (barajadas), luego el resto. */
function elegirSalas(r: Rnd, ctx: CtxTour, preferidos: string[], n: number): Sala[] {
  const con = ctx.abiertas.filter((s) => (ctx.recorridos.get(s.id)?.length ?? 0) > 0);
  const pref = barajar(r, con.filter((s) => preferidos.includes(s.tipo)));
  const resto = barajar(r, con.filter((s) => !preferidos.includes(s.tipo)));
  return [...pref, ...resto].slice(0, n);
}

const anioDe = (ctx: CtxTour, id: string): number => {
  const m = ctx.piezas.get(id)?.fecha?.match(/\b(\d{3,4})\b/);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
};

export function armarItinerario(personalidad: string, visitanteId: string, fecha: string, ctx: CtxTour): Paso[] {
  const r = generador(`${personalidad}:${visitanteId}:${fecha}`);
  const con = ctx.abiertas.filter((s) => (ctx.recorridos.get(s.id)?.length ?? 0) > 0);
  const paso = (room_id: string, piece_id: string, por_que: string): Paso => ({ room_id, piece_id, por_que });

  switch (personalidad) {
    case "scientist": {
      const pasos: Paso[] = [];
      for (const s of elegirSalas(r, ctx, ["ciencia", "visual"], 3)) {
        const ps = ctx.recorridos.get(s.id)!;
        const nasa = ps.filter((p) => p.startsWith("nasa-"));
        const otras = ps.filter((p) => !p.startsWith("nasa-"));
        const orden = [...nasa, ...otras.slice(0, Math.max(0, 4 - nasa.length))];
        for (const p of orden) {
          pasos.push(paso(s.id, p, p.startsWith("nasa-") ? "A NASA image: observe it like data." : "Look for the evidence in what you see."));
        }
      }
      return pasos;
    }
    case "poet": {
      return elegirSalas(r, ctx, ["poetica", "visual"], 3).flatMap((s) =>
        ctx.recorridos.get(s.id)!.slice(0, 4).map((p) => paso(s.id, p, "Read the room in the curator's order and let the images rhyme.")),
      );
    }
    case "historian": {
      return elegirSalas(r, ctx, ["historia", "tematica"], 3).flatMap((s) =>
        ctx.recorridos
          .get(s.id)!
          .map((p, i) => ({ p, i }))
          .sort((a, b) => anioDe(ctx, a.p) - anioDe(ctx, b.p) || a.i - b.i)
          .slice(0, 5)
          .map(({ p }) => paso(s.id, p, "Placed by date, so you can watch time move.")),
      );
    }
    case "detective": {
      const candidatas = barajar(r, con);
      const pasos: Paso[] = [];
      for (const s of candidatas) {
        const retos = ctx.recorridos.get(s.id)!.filter((p) => ctx.conRetos.has(p));
        if (!retos.length) continue;
        pasos.push(paso(s.id, retos[Math.floor(r() * retos.length)], "This piece hides a challenge: the answer is in the picture."));
        if (pasos.length === 6) break;
      }
      return pasos;
    }
    case "wanderer": {
      return barajar(r, con).slice(0, 7).map((s) => {
        const ps = ctx.recorridos.get(s.id)!;
        return paso(s.id, ps[Math.floor(r() * ps.length)], "No plan: follow your curiosity.");
      });
    }
    case "speedrunner": {
      return con.map((s) => {
        const ps = ctx.recorridos.get(s.id)!;
        return paso(s.id, ps[Math.floor(r() * ps.length)], "One piece, one room: keep moving.");
      });
    }
    default:
      return [];
  }
}

/** Siglo de una pieza, por si el recorrido lo quiere mostrar. */
export const sigloDe = (ctx: CtxTour, id: string) => siglo(ctx.piezas.get(id)?.fecha);
