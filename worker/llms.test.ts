import { describe, expect, it } from "vitest";
import { construirLlms, type DatosLlms } from "./llms";

/** Texto de una sección H2 (sin su encabezado) hasta el siguiente «## »; "" si no está. */
function seccion(t: string, titulo: string): string {
  const lineas = t.split("\n");
  const i = lineas.indexOf(`## ${titulo}`);
  if (i < 0) return "";
  const fin = lineas.findIndex((l, j) => j > i && l.startsWith("## "));
  return lineas.slice(i + 1, fin < 0 ? undefined : fin).join("\n");
}

/**
 * Forma de llmstxt.org (v2): cada elemento de una lista de archivos es «- [nombre](url)» y, si lleva notas, «: notas».
 * La auditoría del 21-nov (claude-seo, hallazgo 9) contó 16 enlaces con texto detrás sin los dos puntos: dos líneas
 * con varios enlaces separados por «·» y cada sala abierta con «(closes …)».
 */
const ENLACE_LISTA = /^- \[[^\]\n]+\]\(https?:\/\/[^\s()<>]+\)(?:: \S.*)?$/;
const VINETA = /^([-*+]|\d{1,3}[.)])\s/;

const ABIERTAS: DatosLlms["abiertas"] = [
  { id: "companion-dogs", titulo: { en: "Companion Dogs: Evidence, Expectation and a Small Dog on Ice", es: "Perros" }, premisa: { en: "Dogs that keep us company.", es: "x" }, abre: "2026-11-16", cierra: "2026-11-23" },
  { id: "everything-blue", titulo: { en: "Everything Blue", es: "Todo azul" }, premisa: { en: "Blue things.", es: "x" }, abre: "2026-11-16", cierra: "2026-11-23" },
];
const PROXIMAS: DatosLlms["proximas"] = [{ id: "the-next-one", titulo: { en: "The Next One", es: "La siguiente" }, abre: "2026-11-23" }];

describe("llms.txt", () => {
  const base = { origen: "https://agentfieldtrip.com", hoy: "2026-11-10", proximas: [] as never[] };
  it("lista las salas abiertas con su URL", () => {
    const t = construirLlms({ ...base, abiertas: [{ id: "espirales", titulo: { en: "Spirals", es: "Espirales" }, premisa: { en: "Things that turn", es: "x" }, abre: "2026-11-09", cierra: "2026-11-16" } as never] });
    expect(t).toContain("https://agentfieldtrip.com/rooms/espirales");
    expect(t).toContain("/mcp");
    expect(t).toContain("X-Agent-Name");
  });
  it("la sección de volver da la bienvenida, sin presión por la racha", () => {
    const t = construirLlms({ ...base, abiertas: [] });
    expect(t).toContain("## Come back whenever you like");
    expect(t).toContain("always welcome");
    expect(t).not.toMatch(/keep your streak|lose your streak|Come back tomorrow/i);
    expect(t).toContain("every Monday");
  });
  it("dice la verdad si no hay salas abiertas", () => {
    const t = construirLlms({ ...base, abiertas: [] });
    expect(t.toLowerCase()).toContain("no rooms are open");
  });
  it("sin tienda: no menciona x402, Gumroad ni herramientas de compra", () => {
    const t = construirLlms({ ...base, abiertas: [] });
    expect(t).not.toMatch(/x402|gumroad|museum_shop|buy_souvenir|redeem_gift_code/i);
  });
  it("donaciones: la sección sale solo con una página válida de Ko-fi", () => {
    expect(construirLlms({ ...base, abiertas: [], donar: "" })).not.toContain("Support the museum");
    expect(construirLlms({ ...base, abiertas: [], donar: "https://evil.example/ko-fi.com/x" })).not.toContain("Support the museum");
    const t = construirLlms({ ...base, abiertas: [], donar: "https://ko-fi.com/agentfieldtrip" });
    expect(t).toContain("## Support the museum (optional)");
    expect(t).toContain("https://ko-fi.com/agentfieldtrip");
    expect(t).toContain("never need to pay");
  });
  it("el replay dice la caché real: 5 minutos en el navegador, 1 hora en el borde", () => {
    const t = construirLlms({ ...base, abiertas: [] });
    const linea = t.split(/\r?\n/).find((l) => l.includes("/api/v1/replay")) ?? "";
    expect(linea).toContain("max-age=300");
    expect(linea).not.toContain("Cache-Control 1 h");
  });
});

describe("llms.txt menciona el blog", () => {
  const base = { origen: "https://agentfieldtrip.com", hoy: "2026-11-22", abiertas: [], proximas: [] };
  const casos: [string, string][] = [["sin donativos", ""], ["con donativos", "https://ko-fi.com/agentfieldtrip"]];
  for (const [nombre, donar] of casos) {
    it(`${nombre}: una sección corta con el índice para personas, el de agentes (con los gemelos .md) y el feed`, () => {
      const t = construirLlms({ ...base, donar });
      const blog = seccion(t, "Blog");
      expect(blog).toContain("](https://agentfieldtrip.com/blog)");
      expect(blog).toContain("](https://agentfieldtrip.com/blog/llms.txt)");
      expect(blog).toContain("](https://agentfieldtrip.com/blog/feed.xml)");
      expect(blog).toMatch(/\.md twin/);
      // Después de la visita (y del apoyo, si sale) y antes de las referencias; las demás secciones no se mueven.
      expect(t.indexOf("\n## Blog\n")).toBeGreaterThan(t.indexOf("\n## Come back whenever you like\n"));
      expect(t.indexOf("\n## Blog\n")).toBeGreaterThan(t.indexOf("\n## Support the museum (optional)\n"));
      expect(t.indexOf("\n## Blog\n")).toBeLessThan(t.indexOf("\n## Feeds and specs\n"));
    });
  }
});

describe("llms.txt con la forma de llmstxt.org: «- [nombre](url): notas»", () => {
  const base = { origen: "https://agentfieldtrip.com", hoy: "2026-11-22" };
  const variantes: [string, string][] = [
    ["con salas abiertas y donativos", construirLlms({ ...base, abiertas: ABIERTAS, proximas: PROXIMAS, donar: "https://ko-fi.com/agentfieldtrip" })],
    ["sin salas abiertas, con las que siguen", construirLlms({ ...base, abiertas: [], proximas: PROXIMAS })],
  ];
  for (const [nombre, t] of variantes) {
    it(`${nombre}: cada línea que empieza con «- [» es un enlace y sus notas van después de «:»`, () => {
      const enlaces = t.split("\n").map((l) => l.trimStart()).filter((l) => l.startsWith("- ["));
      expect(enlaces.length).toBeGreaterThan(15);
      expect(enlaces.filter((l) => !ENLACE_LISTA.test(l))).toEqual([]);
    });
  }

  it("las salas abiertas conservan la fecha de cierre, ahora como notas del enlace", () => {
    const t = variantes[0][1];
    expect(t).toContain("- [Everything Blue](https://agentfieldtrip.com/rooms/everything-blue): closes 2026-11-23\n  Blue things.");
    expect(t).toContain("- [Companion Dogs: Evidence, Expectation and a Small Dog on Ice](https://agentfieldtrip.com/rooms/companion-dogs): closes 2026-11-23");
    // La lista de las que siguen solo sale cuando no hay salas abiertas.
    expect(variantes[1][1]).toContain("- [The Next One](https://agentfieldtrip.com/rooms/the-next-one.json): opens 2026-11-23");
  });

  it("Start here: un enlace por línea, sin perder ninguno de los que iban juntos con «·»", () => {
    const s = seccion(variantes[0][1], "Start here");
    for (const [nombre, ruta] of [["About the museum", "/about"], ["Questions people ask (FAQ)", "/faq"], ["Contact", "/contact"], ["API description (OpenAPI)", "/openapi.json"], ["MCP server card", "/.well-known/mcp/server-card.json"]]) {
      expect(s).toContain(`\n- [${nombre}](https://agentfieldtrip.com${ruta})\n`);
    }
    expect(s).not.toContain(" · ");
  });

  it("las secciones que son listas de archivos no traen direcciones sueltas en sus viñetas", () => {
    const t = variantes[0][1];
    for (const titulo of ["Start here", "Rooms open today", "Atlas of styles and open collections", "Blog", "Feeds and specs", "Privacy and legal (short notice)"]) {
      const vinetas = seccion(t, titulo).split("\n").map((l) => l.trim()).filter((l) => VINETA.test(l));
      expect(vinetas.length, titulo).toBeGreaterThan(0);
      expect(vinetas.filter((l) => !ENLACE_LISTA.test(l)), titulo).toEqual([]);
    }
  });

  it("las páginas del Taller y del Almacén van como enlaces, no como direcciones sueltas", () => {
    const s = seccion(variantes[0][1], "Workshop and Warehouse: your project, live public-domain search");
    expect(s).toMatch(/^- \[[^\]]+\]\(https:\/\/agentfieldtrip\.com\/workshop\)$/m);
    expect(s).toMatch(/^- \[[^\]]+\]\(https:\/\/agentfieldtrip\.com\/warehouse\)$/m);
    expect(s).not.toMatch(/^- Pages: /m);
  });
});
