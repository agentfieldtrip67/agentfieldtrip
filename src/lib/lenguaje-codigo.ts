/**
 * El lenguaje de un bloque de código, para marcarlo con class="language-…" (AgentReady AR-READ-05: código con su
 * lenguaje, que un agente puede copiar como ejemplo). Una revisión de legibilidad para agentes vio el 10-nov que ninguno de los 19
 * bloques lo decía. El convertidor a Markdown (html-a-md) lo vuelve la etiqueta de la valla ```lenguaje.
 */
export function lenguajeDe(texto: string): 'json' | 'bash' | 'http' | 'text' {
  const t = texto.trim();
  if (/^[[{]/.test(t)) {
    try {
      JSON.parse(t);
      return 'json';
    } catch {
      /* parece JSON pero no lo es: sigue */
    }
  }
  if (/^(GET|POST|PUT|PATCH|DELETE|HEAD) (https?:\/\/|\/)/.test(t)) return 'http';
  const lineas = t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const comando = /^(\$ )?(curl|npx|npm|pnpm|pip|uv|git|wrangler|claude|codex|node|python3?)\b/;
  const cron = /^([\d*/,-]+\s+){5}\S/;
  if (lineas.length && lineas.every((l) => comando.test(l) || cron.test(l) || /^-|^\\$|\\$/.test(l))) return 'bash';
  return 'text';
}
