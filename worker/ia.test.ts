import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODELO_PRESTADO } from "./prestado";
import { estimarCosto, MODELO_LECTOR, MODELOS_RETIRADOS, preguntar, type IA } from "./ia";

// Cloudflare retiró @cf/qwen/qwen3-30b-a3b-fp8 y Nemotron 3 120B el 20-nov-2026: cada llamada respondía «5028: … was
// deprecated on 2026-11-20» y /loaner se quedaba sin modelo. Esta prueba falla si el lector vuelve a uno retirado.
describe("el modelo lector de /loaner", () => {
  it("no es un modelo que Workers AI ya retiró, y el préstamo usa el mismo", () => {
    expect(MODELOS_RETIRADOS as readonly string[]).not.toContain(MODELO_LECTOR);
    expect(MODELOS_RETIRADOS as readonly string[]).toContain("@cf/nvidia/nemotron-3-120b-a12b");
    expect(MODELO_PRESTADO).toBe(MODELO_LECTOR);
  });

  it("su costo sale del precio de su ficha oficial: 0.0605 USD por millón de tokens de entrada y 0.40 de salida", () => {
    // estimarCosto cuenta 3.5 caracteres por token: 3.5 millones de caracteres = 1 millón de tokens. Resultado en
    // millonésimas de dólar.
    expect(estimarCosto(MODELO_LECTOR, 3_500_000, 0)).toBeCloseTo(60_500, -1);
    expect(estimarCosto(MODELO_LECTOR, 0, 3_500_000)).toBeCloseTo(400_000, -1);
  });

  it("le pide la respuesta con el razonamiento apagado y sin el «/no_think» que solo entendía Qwen3", async () => {
    const vistas: Record<string, unknown>[] = [];
    const ia: IA = {
      async run(_modelo, entrada) {
        vistas.push(entrada);
        return { choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 10, completion_tokens: 2 } };
      },
    };
    const r = await preguntar(ia, MODELO_LECTOR, "sistema", "usuario", 50);
    expect(r.texto).toBe("ok");
    expect(vistas[0].chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(JSON.stringify(vistas[0].messages)).not.toContain("/no_think");
  });

  it("las páginas y el aviso del préstamo nombran el modelo que de verdad se usa", () => {
    for (const archivo of ["src/app/legal/ai/page.tsx", "src/app/loaner/page.tsx", "worker/prestado.ts"]) {
      expect(readFileSync(archivo, "utf8"), archivo).not.toMatch(/qwen/i);
    }
    // El aviso de IA (/legal/ai) dice el identificador exacto del modelo.
    expect(readFileSync("src/app/legal/ai/page.tsx", "utf8")).toContain(`<code>${MODELO_LECTOR}</code>`);
  });
});
