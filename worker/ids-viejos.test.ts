import { describe, expect, it } from "vitest";
import idsEn from "../contenido/ids_en.json";
import { idEstilo, idSala, redireccionIdViejo } from "./ids-viejos";
import { salaDelReferer, salaPedida } from "./sala-visita";

const O = "https://agentfieldtrip.com";
const u = (s: string) => new URL(`${O}${s}`);

describe("ids viejos en español → nuevos en inglés", () => {
  it("salas: página, JSON, Markdown y consulta", () => {
    expect(redireccionIdViejo(u("/rooms/la-mesa-esta-servida"))).toBe(`${O}/rooms/the-table-is-set`);
    expect(redireccionIdViejo(u("/rooms/la-mesa-esta-servida.json"))).toBe(`${O}/rooms/the-table-is-set.json`);
    expect(redireccionIdViejo(u("/rooms/la-mesa-esta-servida.md?x=1"))).toBe(`${O}/rooms/the-table-is-set.md?x=1`);
  });

  it("estilos, carteles y edificios", () => {
    expect(redireccionIdViejo(u("/styles/calcografia-buril-cartografia-xvii"))).toBe(`${O}/styles/copperplate-engraved-cartography`);
    expect(redireccionIdViejo(u("/carteles/la-mesa-esta-servida.webp"))).toBe(`${O}/carteles/the-table-is-set.webp`);
    expect(redireccionIdViejo(u("/carteles/la-mesa-esta-servida-720.webp"))).toBe(`${O}/carteles/the-table-is-set-720.webp`);
    expect(redireccionIdViejo(u("/zones/galeria"))).toBe(`${O}/zones/gallery`);
    expect(redireccionIdViejo(u("/zones/observatorio/"))).toBe(`${O}/zones/observatory`);
  });

  it("?room= viejo en una pieza", () => {
    expect(redireccionIdViejo(u("/pieces/cma-149154?room=la-mesa-esta-servida"))).toBe(`${O}/pieces/cma-149154?room=the-table-is-set`);
    expect(redireccionIdViejo(u("/pieces/cma-149154.json?room=la-mesa-esta-servida"))).toBe(`${O}/pieces/cma-149154.json?room=the-table-is-set`);
  });

  it("nunca manda fuera del sitio, aunque la ruta parezca otro servidor", () => {
    expect(redireccionIdViejo(new URL("https://agentfieldtrip.com//evil.com?room=la-mesa-esta-servida"))).toBeNull();
    expect(redireccionIdViejo(new URL("https://agentfieldtrip.com/%2F%2Fevil.com?room=la-mesa-esta-servida"))).toBeNull();
    expect(redireccionIdViejo(new URL("https://agentfieldtrip.com/rooms?room=la-mesa-esta-servida"))).toBeNull();
    expect(redireccionIdViejo(u("/rooms/la-mesa-esta-servida"))!.startsWith(`${O}/`)).toBe(true);
  });

  it("las direcciones nuevas y las que no son de sala no se tocan", () => {
    for (const r of ["/rooms/the-table-is-set", "/rooms", "/styles", "/zones/gallery", "/pieces/cma-149154?room=the-table-is-set", "/", "/llms.txt", "/rooms/no-existe"]) {
      expect(redireccionIdViejo(u(r))).toBeNull();
    }
  });

  it("ningún id nuevo es id viejo de otra cosa (no hay redirecciones en cadena ni bucles)", () => {
    for (const tipo of ["rooms", "styles"] as const) {
      const m: Record<string, string> = idsEn[tipo];
      const viejos = new Set(Object.keys(m));
      const nuevos = Object.values(m);
      expect(new Set(nuevos).size).toBe(nuevos.length);
      for (const [v, n] of Object.entries(m)) if (v !== n) expect(viejos.has(n)).toBe(false);
      for (const n of nuevos) expect(n).toMatch(/^[a-z0-9][a-z0-9-]{0,80}$/);
    }
  });

  it("MCP, ?room= y la página anterior aceptan el id viejo", () => {
    expect(idSala("la-mesa-esta-servida")).toBe("the-table-is-set");
    expect(idSala("the-table-is-set")).toBe("the-table-is-set");
    expect(idEstilo("calcografia-buril-cartografia-xvii")).toBe("copperplate-engraved-cartography");
    expect(salaPedida("la-mesa-esta-servida")).toBe("the-table-is-set");
    expect(salaDelReferer("https://agentfieldtrip.com/rooms/la-mesa-esta-servida", "agentfieldtrip.com")).toBe("the-table-is-set");
  });
});

describe("lo guardado antes del cambio", () => {
  it("rutas de visitas viejas se leen con el id vigente", async () => {
    const { rutaVigente, idOriginalSala } = await import("./ids-viejos");
    expect(rutaVigente("/rooms/la-mesa-esta-servida.json")).toBe("/rooms/the-table-is-set.json");
    expect(rutaVigente("/zones/galeria")).toBe("/zones/gallery");
    expect(rutaVigente("mcp:get_style/calcografia-buril-cartografia-xvii")).toBe("mcp:get_style/copperplate-engraved-cartography");
    expect(rutaVigente("mcp:get_room")).toBe("mcp:get_room");
    expect(rutaVigente("/pieces/cma-149154")).toBe("/pieces/cma-149154");
    expect(idOriginalSala("the-table-is-set")).toBe("la-mesa-esta-servida");
  });
});
