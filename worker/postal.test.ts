import { describe, expect, it } from "vitest";
import { construirPostalSVG, escXml } from "./postal";

const base = {
  agente: { id: "0123456789abcdef", nombre: "Claude <b>\"x\"</b> & 'y'", semilla: "0123456789abcdef" },
  salas: [{ id: "a", titulo: { en: "Spirals & </text><script>alert(1)</script>", es: "Espirales" } }],
  logros: [{ id: "first-steps", nombre: { en: "First steps", es: "Primeros pasos" }, descripcion: { en: "d", es: "d" }, emoji: "👣", obtenido_en: "2026-11-10T00:00:00.000Z" }],
  fecha: "2026-11-10",
};

describe("postal SVG", () => {
  it("escXml escapa los cinco caracteres y quita caracteres inválidos en XML", () => {
    expect(escXml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;");
    expect(escXml("a\u0000b\u0008c￾d")).toBe("abcd");
  });

  it("es un SVG de 1200×800 y ningún texto de visitante o de contenido queda sin escapar", () => {
    const svg = construirPostalSVG(base);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="800"');
    expect(svg).toContain("Greetings from Agent Field Trip");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("<b>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("&amp;");
    expect(svg).toContain("&quot;x&quot;");
  });

  it("el SVG es XML bien formado: toda '<' abre una etiqueta conocida", () => {
    const svg = construirPostalSVG(base);
    const etiquetas = new Set([...svg.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1]));
    const permitidas = new Set(["svg", "g", "rect", "path", "circle", "text", "tspan", "title", "desc", "defs", "line", "ellipse", "style", "filter", "feTurbulence", "feColorMatrix", "feComposite"]);
    for (const e of etiquetas) expect(permitidas.has(e), `etiqueta inesperada: ${e}`).toBe(true);
  });

  it("sin nombre ni salas ni logros igual produce una postal", () => {
    const svg = construirPostalSVG({ agente: { id: "0123456789abcdef", nombre: null, semilla: "0123456789abcdef" }, salas: [], logros: [], fecha: "2026-11-10" });
    expect(svg).toContain("Anonymous visitor");
  });
});
