import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { skillVisita } from "./descubrimiento";
import { construirLlms } from "./llms";

/**
 * Dato falso quitado el 10-nov-2026: los paquetes `agentfieldtrip` de npm y PyPI NO están publicados (el registro dice
 * 404), así que ningún texto del museo manda a instalarlos. El SDK y la CLI son de código abierto en GitHub.
 */
const INSTALAR = /(npm|pnpm|yarn)\s+(install|i|add)\s+agentfieldtrip|pip\s+install\s+agentfieldtrip|npx\s+agentfieldtrip|uvx\s+agentfieldtrip/i;
const GITHUB = "https://github.com/agentfieldtrip/agent-field-trip";

describe("ningún texto manda a instalar paquetes que no existen", () => {
  it("llms.txt apunta a GitHub y dice que npm y PyPI llegarán", () => {
    const t = construirLlms({ origen: "https://agentfieldtrip.com", hoy: "2026-11-10", abiertas: [], proximas: [] });
    expect(t).not.toMatch(INSTALAR);
    expect(t).toContain(GITHUB);
    expect(t).toMatch(/npm and PyPI packages will follow once they are published/);
  });

  it("la skill de visita igual", () => {
    const t = skillVisita("https://agentfieldtrip.com");
    expect(t).not.toMatch(INSTALAR);
    expect(t).toContain(GITHUB);
    expect(t).toMatch(/not on npm or PyPI yet/);
  });

  it("la página /developers (inglés y español) igual", () => {
    const t = readFileSync(join(process.cwd(), "src", "app", "developers", "page.tsx"), "utf8");
    expect(t).not.toMatch(INSTALAR);
    expect(t).toContain(GITHUB);
    expect(t).toMatch(/not published on npm or PyPI yet/);
    expect(t).toMatch(/Todavía no están publicados en npm ni en PyPI/);
  });
});
