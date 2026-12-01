import { describe, expect, it } from "vitest";
import { Difusor, NOMBRE_OCULTO, type AgenteMapa } from "./mapa-logica";

// Ronda 4 (revisión automática del commit ac9868b): un bloqueo no debe dejar salir el nombre desde la cola.
const agente = (id: string, nombre: string): AgenteMapa =>
  ({ id, nombre, semilla: id, sala_id: null, pieza_id: null, ruta: "/x", clase: "agente", familia: "otro" }) as unknown as AgenteMapa;

describe("Difusor.ocultar", () => {
  it("si el agente bloqueado espera en la cola, el lote sale con el nombre oculto", () => {
    const d = new Difusor();
    expect(d.agregar(agente("a1", "Primero"), 1_000)).not.toBeNull(); // sale enseguida y abre la ventana
    expect(d.agregar(agente("b2", "Nombre Feo"), 1_100)).toBeNull(); // queda en cola
    d.ocultar("b2");
    const lote = d.vaciar(2_500);
    expect(lote.map((a) => a.nombre)).toEqual([NOMBRE_OCULTO]);
  });

  it("ocultar a alguien que no está en la cola no cambia nada", () => {
    const d = new Difusor();
    d.agregar(agente("a1", "Primero"), 1_000);
    d.agregar(agente("c3", "Otra"), 1_100);
    d.ocultar("zz");
    expect(d.vaciar(2_500).map((a) => a.nombre)).toEqual(["Otra"]);
  });
});
