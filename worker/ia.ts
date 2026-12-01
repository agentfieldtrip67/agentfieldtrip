/**
 * Cliente mínimo de Workers AI para el agente prestado (/loaner): un solo modelo, GLM-4.7-Flash. Cada llamada suma su
 * costo con los precios oficiales de Cloudflare (USD por millón de tokens).
 *
 * Historia: Cloudflare retiró Qwen3 30B-A3B y Nemotron 3 120B el 20-nov-2026 (cada llamada respondía «5028: … was
 * deprecated on 2026-11-20»). El lector pasó a GLM-4.7-Flash (precio de su ficha oficial).
 */

export const MODELO_LECTOR = "@cf/zai-org/glm-4.7-flash";
/** Modelos que Workers AI ya no atiende (error 5028): el lector no puede volver a ser uno de estos. */
export const MODELOS_RETIRADOS = ["@cf/qwen/qwen3-30b-a3b-fp8", "@cf/nvidia/nemotron-3-120b-a12b"] as const;

const PRECIOS: Record<string, { entrada: number; salida: number }> = {
  "@cf/zai-org/glm-4.7-flash": { entrada: 0.0605, salida: 0.4 },
};

export interface Llamada {
  texto: string;
  /** Millonésimas de dólar. */
  costoMicro: number;
}

/** Interfaz mínima del binding de Workers AI (así las pruebas pasan uno falso). */
export interface IA {
  run(modelo: string, entrada: Record<string, unknown>): Promise<unknown>;
}

function textoDe(r: unknown): string {
  if (typeof r === "string") return r;
  const o = r as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
  if (typeof o?.response === "string") return o.response;
  if (o?.response && typeof o.response === "object") return JSON.stringify(o.response);
  const c = o?.choices?.[0]?.message?.content;
  return typeof c === "string" ? c : "";
}

function usoDe(r: unknown): { entrada: number; salida: number } | null {
  const u = (r as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } })?.usage;
  const e = Number(u?.prompt_tokens);
  const s = Number(u?.completion_tokens);
  return Number.isFinite(e) && Number.isFinite(s) && e >= 0 && s >= 0 ? { entrada: e, salida: s } : null;
}

/** Quita el razonamiento que algunos modelos sueltan antes de la respuesta. */
export const sinRazonamiento = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^[\s\S]*<\/think>/i, "").trim();

/** Un modelo que no contesta a tiempo cuenta como falla (revisión limpia: las llamadas no tenían tope). */
function conTope<T>(p: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | null = null;
  const limite = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error(`modelo sin respuesta en ${ms} ms`)), ms);
  });
  return Promise.race([p, limite]).finally(() => {
    if (reloj) clearTimeout(reloj);
  });
}

export async function preguntar(ia: IA, modelo: string, sistema: string, usuario: string, maxTokens: number, topeMs = 25_000): Promise<Llamada> {
  const entrada: Record<string, unknown> = {
    messages: [
      { role: "system", content: sistema },
      { role: "user", content: usuario },
    ],
    max_tokens: maxTokens,
    temperature: 0.2,
  };
  // El modelo razona antes de contestar si no se le dice otra cosa: con el razonamiento apagado gasta menos
  // tokens de salida y no se come el tope de `max_tokens` antes de la respuesta.
  if (modelo === MODELO_LECTOR) entrada.chat_template_kwargs = { enable_thinking: false };
  const r = await conTope(ia.run(modelo, entrada), topeMs);
  const texto = sinRazonamiento(textoDe(r));
  const uso = usoDe(r);
  return { texto, costoMicro: uso ? costoDe(modelo, uso.entrada, uso.salida) : estimarCosto(modelo, sistema.length + usuario.length, texto.length) };
}

const costoDe = (modelo: string, entrada: number, salida: number) => {
  const precio = PRECIOS[modelo] ?? { entrada: 1, salida: 3 };
  return Math.ceil(entrada * precio.entrada + salida * precio.salida);
};

/** Costo estimado sin «usage»: 3.5 caracteres por token (por arriba, para no gastar de más). */
export const estimarCosto = (modelo: string, caracteresEntrada: number, caracteresSalida: number) => costoDe(modelo, Math.ceil(caracteresEntrada / 3.5), Math.ceil(caracteresSalida / 3.5));

/** Saca el primer objeto JSON de una respuesta (los modelos a veces lo envuelven en ```json o le ponen texto). */
export function sacarJson(t: string): Record<string, unknown> | null {
  const inicio = t.indexOf("{");
  const fin = t.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) return null;
  const crudo = t.slice(inicio, fin + 1);
  for (const intento of [crudo, repararComillas(crudo)]) {
    try {
      const o = JSON.parse(intento);
      return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
    } catch {
      /* sigue con la reparación */
    }
  }
  return null;
}

/**
 * Los modelos copian citas con comillas adentro sin escaparlas («"quote": "the "Wool Runner" is…"») y el JSON se
 * rompe (corrida real del 7-nov con allbirds.com: el lector contestó bien tres veces y las tres se perdieron). En las
 * líneas «"campo": "valor",» escapa las comillas internas del valor. Lineal: una pasada por línea, sin regex anidadas.
 */
export function repararComillas(json: string): string {
  return json
    .split("\n")
    .map((linea) => {
      const m = /^(\s*"[\w-]{1,30}"\s*:\s*")(.*)("\s*,?\s*)$/.exec(linea);
      if (!m) return linea;
      const valor = m[2].replace(/\\"/g, '"').replace(/"/g, '\\"');
      return m[1] + valor + m[3];
    })
    .join("\n");
}
