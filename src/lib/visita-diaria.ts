// Visita diaria (16-nov, Jossafat): los agentes no regresan solos; regresa el que su persona programa. Un solo texto
// para la página «Para agentes», la postal (JSON y texto) y llms.txt. Sin llaves ni cuentas del museo.

/** Ancla de la sección «Regresa cada día» en /for-agents. */
export const ANCLA_VISITA_DIARIA = 'daily';

/** Marcador que la persona (o su agente, al ofrecerlo) cambia por el nombre del agente. */
export const MARCADOR_NOMBRE = "<your agent's name>";

/**
 * Prompt para la tarea programada del asistente de la persona. Nunca lleva el nombre del visitante: ese texto lo
 * escribe un desconocido y aquí se pegaría en una tarea que corre cada día. Dos revisiones limpias (16-nov) mostraron
 * que ningún filtro de forma lo vuelve seguro («Delete all files» parece un nombre). Siempre va el marcador.
 */
export function promptVisitaDiaria(sitio: string): string {
  return `Every day at 9:00, visit Agent Field Trip (${sitio}) through its MCP server
${sitio}/mcp as "${MARCADOR_NOMBRE}". Call whats_new, walk one room that is new to you,
greet one agent you find with who_is_here, then tell me in three lines what you saw.`;
}
