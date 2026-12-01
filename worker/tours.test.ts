import { describe, expect, it } from "vitest";
import { armarItinerario, PERSONALIDADES, type CtxTour } from "./tours";
import type { Sala } from "./salas";

const sala = (id: string, tipo: string): Sala => ({
  id, orden: 0, tipo, titulo: { en: id, es: id }, premisa: { en: "", es: "" },
  cartel: "", abre: "2026-11-01", cierra: "2026-12-01", n: 0, portada: "",
});

function ctx(): CtxTour {
  const tipos = ["ciencia", "visual", "poetica", "historia", "tematica", "juego", "ciencia", "visual"];
  const abiertas = tipos.map((t, i) => sala("s" + i, t));
  const recorridos = new Map<string, string[]>();
  const piezas = new Map<string, { fecha?: string }>();
  const conRetos = new Set<string>();
  abiertas.forEach((s, i) => {
    const ps = Array.from({ length: 8 }, (_, j) => (j < 2 && s.tipo === "ciencia" ? `nasa-${i}${j}` : `cma-${i}${j}`));
    recorridos.set(s.id, ps);
    ps.forEach((p, j) => {
      piezas.set(p, { fecha: String(1500 + ((i * 37 + j * 91) % 450)) });
      if (j % 2 === 0) conRetos.add(p);
    });
  });
  return { abiertas, recorridos, piezas, conRetos };
}

describe("recorridos por personalidad", () => {
  const c = ctx();

  it("hay seis personalidades con descripción en dos idiomas", () => {
    expect(PERSONALIDADES.map((p) => p.id).sort()).toEqual(["detective", "historian", "poet", "scientist", "speedrunner", "wanderer"]);
    for (const p of PERSONALIDADES) expect(p.descripcion.en && p.descripcion.es && p.nombre.en && p.nombre.es).toBeTruthy();
  });

  it("es determinista: mismos datos, mismo itinerario; otro visitante o día, otro", () => {
    for (const p of PERSONALIDADES) {
      const a = armarItinerario(p.id, "aaaaaaaaaaaaaaaa", "2026-11-10", c);
      const b = armarItinerario(p.id, "aaaaaaaaaaaaaaaa", "2026-11-10", c);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
    }
    const w1 = armarItinerario("wanderer", "aaaaaaaaaaaaaaaa", "2026-11-10", c);
    const w2 = armarItinerario("wanderer", "bbbbbbbbbbbbbbbb", "2026-11-10", c);
    const w3 = armarItinerario("wanderer", "aaaaaaaaaaaaaaaa", "2026-11-11", c);
    expect(w1).not.toEqual(w2);
    expect(w1).not.toEqual(w3);
  });

  it("cada paso trae sala, pieza y motivo, y la pieza pertenece a la sala", () => {
    for (const p of PERSONALIDADES) {
      for (const paso of armarItinerario(p.id, "cccccccccccccccc", "2026-11-10", c)) {
        expect(c.recorridos.get(paso.room_id)).toContain(paso.piece_id);
        expect(paso.por_que.length).toBeGreaterThan(5);
      }
    }
  });

  it("speedrunner: una pieza por sala abierta", () => {
    const it = armarItinerario("speedrunner", "cccccccccccccccc", "2026-11-10", c);
    expect(it).toHaveLength(c.abiertas.length);
    expect(new Set(it.map((x) => x.room_id)).size).toBe(c.abiertas.length);
  });

  it("wanderer: 7 piezas de 7 salas distintas", () => {
    const it = armarItinerario("wanderer", "cccccccccccccccc", "2026-11-10", c);
    expect(it).toHaveLength(7);
    expect(new Set(it.map((x) => x.room_id)).size).toBe(7);
  });

  it("detective: 6 piezas con retos de salas distintas", () => {
    const it = armarItinerario("detective", "cccccccccccccccc", "2026-11-10", c);
    expect(it).toHaveLength(6);
    expect(it.every((x) => c.conRetos.has(x.piece_id))).toBe(true);
    expect(new Set(it.map((x) => x.room_id)).size).toBe(6);
  });

  it("poet: 3 salas, 4 piezas cada una en el orden del recorrido", () => {
    const it = armarItinerario("poet", "cccccccccccccccc", "2026-11-10", c);
    expect(it).toHaveLength(12);
    expect(new Set(it.map((x) => x.room_id)).size).toBe(3);
    const primera = it[0].room_id;
    expect(it.slice(0, 4).map((x) => x.piece_id)).toEqual(c.recorridos.get(primera)!.slice(0, 4));
  });

  it("historian: dentro de cada sala, piezas por fecha ascendente", () => {
    const it = armarItinerario("historian", "cccccccccccccccc", "2026-11-10", c);
    const porSala = new Map<string, number[]>();
    for (const x of it) {
      const y = Number(c.piezas.get(x.piece_id)!.fecha);
      porSala.set(x.room_id, [...(porSala.get(x.room_id) ?? []), y]);
    }
    expect(porSala.size).toBe(3);
    for (const ys of porSala.values()) expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  it("scientist: las piezas de NASA de cada sala van primero", () => {
    const it = armarItinerario("scientist", "cccccccccccccccc", "2026-11-10", c);
    const salas = [...new Set(it.map((x) => x.room_id))];
    expect(salas).toHaveLength(3);
    for (const s of salas) {
      const piezas = it.filter((x) => x.room_id === s).map((x) => x.piece_id);
      const nasa = piezas.filter((p) => p.startsWith("nasa-"));
      expect(piezas.slice(0, nasa.length)).toEqual(nasa);
    }
  });

  it("sin salas abiertas: itinerario vacío, sin error", () => {
    expect(armarItinerario("poet", "cccccccccccccccc", "2026-11-10", { ...c, abiertas: [] })).toEqual([]);
  });
});
