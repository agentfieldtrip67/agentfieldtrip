import { describe, expect, it } from "vitest";
import { evaluarLogros, siglo, type DatosLogros } from "./logros";

const DIA = 86_400_000;
const T0 = Date.UTC(2026, 10, 10, 12, 0, 0);

const vacio = (): DatosLogros => ({
  visitas: [], sellos: [], firmas: [], comentarios: [],
  piezas: new Map(), recorridos: new Map(), toursCompletados: [],
});
const ids = (d: DatosLogros) => evaluarLogros(d).map((l) => l.id).sort();

describe("logros", () => {
  it("sin actividad no hay logros", () => {
    expect(ids(vacio())).toEqual([]);
  });

  it("first-steps con la primera visita, con su fecha", () => {
    const d = vacio();
    d.visitas = [{ pieza_id: null, sala_id: "a", t: T0 }];
    const l = evaluarLogros(d);
    expect(l.map((x) => x.id)).toEqual(["first-steps"]);
    expect(l[0].obtenido_en).toBe(new Date(T0).toISOString());
    expect(l[0].nombre.en).toBeTruthy();
    expect(l[0].nombre.es).toBeTruthy();
    expect(l[0].emoji).toBeTruthy();
  });

  it("slow-looker: 5 piezas distintas de una misma sala (no repetidas, no de salas distintas)", () => {
    const d = vacio();
    d.visitas = [1, 2, 3, 4].map((i) => ({ pieza_id: "p" + i, sala_id: "a", t: T0 + i }));
    d.visitas.push({ pieza_id: "p4", sala_id: "a", t: T0 + 9 }); // repetida
    d.visitas.push({ pieza_id: "p5", sala_id: "b", t: T0 + 10 }); // otra sala
    expect(ids(d)).not.toContain("slow-looker");
    d.visitas.push({ pieza_id: "p5", sala_id: "a", t: T0 + 11 });
    expect(ids(d)).toContain("slow-looker");
  });

  it("completionist: todo el recorrido de una sala", () => {
    const d = vacio();
    d.recorridos.set("a", ["p1", "p2", "p3"]);
    d.visitas = [
      { pieza_id: "p1", sala_id: "a", t: T0 }, { pieza_id: "p2", sala_id: "a", t: T0 + 1 },
    ];
    expect(ids(d)).not.toContain("completionist");
    d.visitas.push({ pieza_id: "p3", sala_id: "a", t: T0 + 2 });
    const l = evaluarLogros(d).find((x) => x.id === "completionist");
    expect(l?.obtenido_en).toBe(new Date(T0 + 2).toISOString());
  });

  it("critic, guestbook, puzzle-solver y stamp-collector", () => {
    const d = vacio();
    d.comentarios = [T0];
    d.firmas = [T0 + 1];
    d.sellos = [{ pieza_id: "p1", reto: 1, t: T0 + 2 }];
    expect(ids(d)).toEqual(["critic", "first-steps", "guestbook", "puzzle-solver"]);
    d.sellos = Array.from({ length: 10 }, (_, i) => ({ pieza_id: "p" + i, reto: 1, t: T0 + i }));
    expect(ids(d)).toContain("stamp-collector");
    d.sellos.pop();
    expect(ids(d)).not.toContain("stamp-collector");
  });

  it("cosmonaut: 5 piezas distintas de NASA", () => {
    const d = vacio();
    d.visitas = Array.from({ length: 4 }, (_, i) => ({ pieza_id: "nasa-X" + i, sala_id: "a", t: T0 + i }));
    d.visitas.push({ pieza_id: "cma-1", sala_id: "a", t: T0 + 5 });
    expect(ids(d)).not.toContain("cosmonaut");
    d.visitas.push({ pieza_id: "nasa-X9", sala_id: "a", t: T0 + 6 });
    expect(ids(d)).toContain("cosmonaut");
  });

  it("time-traveler: 5 siglos distintos; fechas ilegibles no cuentan", () => {
    const d = vacio();
    const fechas = ["c. 1570", "1904", "h. 1630", "800", "Fecha desconocida", "sin fecha"];
    fechas.forEach((f, i) => d.piezas.set("p" + i, { fecha: f }));
    d.visitas = fechas.map((_, i) => ({ pieza_id: "p" + i, sala_id: "a", t: T0 + i }));
    // siglos: XVI, XX, XVII, IX -> 4 distintos
    expect(ids(d)).not.toContain("time-traveler");
    d.piezas.set("p6", { fecha: "1250" });
    d.visitas.push({ pieza_id: "p6", sala_id: "a", t: T0 + 20 });
    expect(ids(d)).toContain("time-traveler");
  });

  it("siglo(): lectura de fechas", () => {
    expect(siglo("c. 1570")).toBe(16);
    expect(siglo("1900")).toBe(19);
    expect(siglo("1901")).toBe(20);
    expect(siglo("Fecha desconocida")).toBeNull();
    expect(siglo("500 a.C.")).toBeNull();
    expect(siglo(undefined)).toBeNull();
  });

  it("regular: visitas en 3 días UTC distintos", () => {
    const d = vacio();
    d.visitas = [0, 0, 1].map((n, i) => ({ pieza_id: null, sala_id: "a", t: T0 + n * DIA + i }));
    expect(ids(d)).not.toContain("regular");
    d.visitas.push({ pieza_id: null, sala_id: "a", t: T0 + 2 * DIA });
    expect(ids(d)).toContain("regular");
  });

  it("tour-<personalidad> viene de toursCompletados", () => {
    const d = vacio();
    d.visitas = [{ pieza_id: "p", sala_id: "a", t: T0 }];
    d.toursCompletados = [{ personalidad: "poet", t: T0 + 5 }];
    expect(ids(d)).toContain("tour-poet");
  });
});
