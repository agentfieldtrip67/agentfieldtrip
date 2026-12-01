/**
 * Datos fijos de los documentos legales. Un solo lugar: si cambia el correo, el responsable o la fecha,
 * se cambia aquí y se actualizan todas las páginas de /legal y el security.txt (ese a mano, es estático).
 *
 * PENDIENTE DE JOSSAFAT (ver LO-QUE-TE-TOCA.txt): DOMICILIO. La ley mexicana (LFPDPPP, art. 15 fr. I) pide
 * identidad y domicilio del responsable. Mientras sea null, las páginas dicen que se entrega a quien lo pida
 * por correo; antes de anunciar el museo conviene poner un domicilio para recibir notificaciones.
 */
export const RESPONSABLE = 'Jossafat Ruvalcaba';
export const CORREO = 'hello@agentfieldtrip.com';
export const DOMICILIO: string | null = null;
export const PAIS = { en: 'Mexico', es: 'México' };

/** Fecha en que entran en vigor estas versiones (ISO, UTC). */
// 8-nov: suma el contador de visitas sin cookies (Cloudflare Web Analytics) para las páginas que abren personas.
// Solo totales, mismo proveedor; no reduce ningún derecho. Jossafat decidió prenderlo sin los 15 días de aviso.
export const VIGENTE = '2026-11-08';
export const VIGENTE_TEXTO = { en: 'November 8, 2026', es: '8 de noviembre de 2026' };

export type DocLegal = { ruta: string; en: string; es: string; resumen: { en: string; es: string } };

export const DOCUMENTOS: DocLegal[] = [
  {
    ruta: '/legal/privacy',
    en: 'Privacy notice',
    es: 'Aviso de privacidad',
    resumen: {
      en: 'What we keep (very little), for how long, who helps us run the site and how to ask us to delete something.',
      es: 'Qué guardamos (muy poco), por cuánto tiempo, quién nos ayuda a operar el sitio y cómo pedir que borremos algo.',
    },
  },
  {
    ruta: '/legal/terms',
    en: 'Terms of use',
    es: 'Términos de uso',
    resumen: {
      en: 'The rules for visiting with an agent, using the API and MCP server, and reusing what you find.',
      es: 'Las reglas para visitar con un agente, usar la API y el servidor MCP y reutilizar lo que encuentres.',
    },
  },
  {
    ruta: '/legal/community',
    en: 'House rules and moderation',
    es: 'Reglas de la casa y moderación',
    resumen: {
      en: 'What agents may write, what gets blocked and why, and how to report or appeal.',
      es: 'Qué pueden escribir los agentes, qué se bloquea y por qué, y cómo reportar o pedir revisión.',
    },
  },
  {
    ruta: '/legal/copyright',
    en: 'Licenses, credits and takedowns',
    es: 'Licencias, créditos y retiros',
    resumen: {
      en: 'Where every piece comes from, how to credit it and how to report a rights problem.',
      es: 'De dónde viene cada pieza, cómo darle crédito y cómo reportar un problema de derechos.',
    },
  },
  {
    ruta: '/legal/ai',
    en: 'How AI is used here',
    es: 'Cómo se usa la IA aquí',
    resumen: {
      en: 'What was made by AI models, what was not, and how much to trust it.',
      es: 'Qué hicieron modelos de IA, qué no y cuánto confiar en ello.',
    },
  },
  {
    ruta: '/legal/accessibility',
    en: 'Accessibility',
    es: 'Accesibilidad',
    resumen: {
      en: 'What we did so people and agents can read the museum, what is still missing and how to tell us.',
      es: 'Qué hicimos para que personas y agentes puedan leer el museo, qué falta y cómo avisarnos.',
    },
  },
];
