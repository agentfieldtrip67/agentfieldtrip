import { describe, expect, it } from "vitest";
import { cuentaDe, lunesDe, semanaDelPlan, sinCondicionales } from "./rotacion";

describe("H7: la rotación semanal sobre el HTML estático", () => {
  it("la semana es el lunes UTC de hoy", () => {
    expect(lunesDe("2026-11-05")).toBe("2026-11-02"); // jueves
    expect(lunesDe("2026-11-09")).toBe("2026-11-09"); // lunes
    expect(lunesDe("2026-11-08")).toBe("2026-11-02"); // domingo
  });

  it("dentro del plan del build: antes de la primera, la primera; pasado el horizonte, la última", () => {
    const meta = "2026-11-02 2026-12-28";
    expect(semanaDelPlan(meta, "2026-11-05")).toBe("2026-11-02");
    expect(semanaDelPlan(meta, "2026-11-12")).toBe("2026-11-09");
    expect(semanaDelPlan(meta, "2026-10-20")).toBe("2026-11-02");
    expect(semanaDelPlan(meta, "2027-03-01")).toBe("2026-12-28");
  });

  it("sin meta o con fechas raras no se toca nada", () => {
    expect(semanaDelPlan(null, "2026-11-05")).toBeNull();
    expect(semanaDelPlan("hola mundo", "2026-11-05")).toBeNull();
    expect(semanaDelPlan("2026-12-28 2026-11-02", "2026-11-05")).toBeNull();
  });

  it("las cuentas por semana", () => {
    expect(cuentaDe("2026-11-02:12 2026-11-09:10", "2026-11-09")).toBe("10");
    expect(cuentaDe("2026-11-02:12", "2026-11-09")).toBeNull();
    expect(cuentaDe("2026-11-02:<b>", "2026-11-02")).toBeNull(); // solo números
  });

  it("la petición al asset va sin cabeceras condicionales (un 304 dejaría la semana vieja)", () => {
    const req = sinCondicionales(new Request("https://x.test/rooms", { headers: { "if-none-match": '"abc"', "if-modified-since": "x", accept: "text/html" } }));
    expect(req.headers.get("if-none-match")).toBeNull();
    expect(req.headers.get("if-modified-since")).toBeNull();
    expect(req.headers.get("accept")).toBe("text/html");
  });
});
