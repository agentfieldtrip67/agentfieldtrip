import { describe, expect, it } from "vitest";
import { estadoSala, proximasTres, type Sala } from "./salas";

const sala = (id: string, abre: string, cierra: string): Sala => ({
  id, orden: 0, tipo: "x", titulo: { en: id, es: id }, premisa: { en: "", es: "" },
  cartel: "", abre, cierra, n: 1, portada: "p",
});

describe("estado de las salas por fecha (UTC)", () => {
  const s = sala("a", "2026-11-09", "2026-11-16");
  it("próxima antes de abrir", () => expect(estadoSala(s, "2026-11-08")).toBe("proxima"));
  it("abierta el día que abre", () => expect(estadoSala(s, "2026-11-09")).toBe("abierta"));
  it("abierta el último día", () => expect(estadoSala(s, "2026-11-15")).toBe("abierta"));
  it("archivo el día que cierra", () => expect(estadoSala(s, "2026-11-16")).toBe("archivo"));
  it("las 3 siguientes en orden de apertura", () => {
    const todas = [sala("c", "2026-12-01", "2026-12-08"), sala("a", "2026-11-09", "2026-11-16"),
      sala("b", "2026-11-20", "2026-11-27"), sala("d", "2026-12-05", "2026-12-12"), sala("e", "2026-10-01", "2026-10-08")];
    expect(proximasTres(todas, "2026-11-10").map((x) => x.id)).toEqual(["b", "c", "d"]);
  });
});
