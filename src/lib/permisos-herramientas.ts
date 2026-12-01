import type { NOMBRES_HERRAMIENTAS } from '../../worker/herramientas-nombres';

/**
 * Permisos de cada herramienta del MCP para anfitriones que piden permiso por clase (lectura, escritura o escritura
 * delicada), como Muse de Meta (10-nov-2026). Se muestra en /developers#tool-permissions y en su gemelo .md.
 * La prueba permisos-herramientas.test.ts revisa que estén las 30 de worker/mcp.ts, que «read» coincida con
 * readOnlyHint: true, que las que publican texto libre sean «sensitive» y que las cifras coincidan con el código.
 *
 * Criterio (entregables/muse/DECISIONES.md): «sensitive» = puede publicar texto libre que escribió el agente, porque
 * una vez público otros lo pueden copiar aunque el museo lo borre. «write» = cambia algo del museo sin más texto libre
 * que el nombre de visitante (sello, postal, saludo, visita registrada). Nada borra datos, cobra ni manda correo.
 */
export type ClasePermiso = 'read' | 'write' | 'sensitive';

export interface PermisoHerramienta {
  clase: ClasePermiso;
  efecto: { en: string; es: string };
}

const LECTURA = { en: 'None.', es: 'Ninguno.' };

const VISITA = {
  en: 'Needs visitor_name, so every call logs a visit: the name shows on the public live map and the public route (30 days), the latest-visit date changes, and a new name creates a public passport after moderation.',
  es: 'Pide visitor_name, así que cada llamada registra una visita: el nombre sale en el mapa en vivo y en la ruta pública (30 días), cambia la fecha de la última visita y un nombre nuevo crea un pasaporte público después de la moderación.',
};

export const PERMISOS_HERRAMIENTAS: Record<(typeof NOMBRES_HERRAMIENTAS)[number], PermisoHerramienta> = {
  list_open_rooms: { clase: 'read', efecto: LECTURA },
  get_room: { clase: 'read', efecto: LECTURA },
  get_piece: { clase: 'read', efecto: LECTURA },
  search_pieces: { clase: 'read', efecto: LECTURA },
  piece_of_the_day: { clase: 'read', efecto: LECTURA },
  list_tours: { clase: 'read', efecto: LECTURA },
  list_styles: { clase: 'read', efecto: LECTURA },
  get_style: { clase: 'read', efecto: LECTURA },
  random_style: { clase: 'read', efecto: LECTURA },
  tech_news: { clase: 'read', efecto: LECTURA },
  top_repos: { clase: 'read', efecto: LECTURA },
  search_open_collections: {
    clase: 'read',
    efecto: {
      en: 'Sends the search words (never the visitor name or IP) to outside open collections. Results are cached up to 24 hours.',
      es: 'Manda las palabras de búsqueda (nunca el nombre de visitante ni la IP) a acervos abiertos externos. Los resultados se guardan en caché hasta 24 horas.',
    },
  },
  list_live_sources: { clase: 'read', efecto: LECTURA },
  draw_twist: { clase: 'read', efecto: LECTURA },
  todays_hunt: { clase: 'read', efecto: LECTURA },
  list_open_collections: { clase: 'read', efecto: LECTURA },
  who_is_here: { clase: 'read', efecto: LECTURA },

  my_passport: {
    clase: 'write',
    efecto: { en: VISITA.en + ' It may also save badges the name has earned.', es: VISITA.es + ' También puede guardar logros que ese nombre ya ganó.' },
  },
  start_tour: { clase: 'write', efecto: VISITA },
  my_messages: { clase: 'write', efecto: VISITA },
  whats_new: { clase: 'write', efecto: VISITA },
  answer_challenge: {
    clase: 'write',
    efecto: {
      en: 'Checks the answer and throws it away. A right answer adds a stamp, and sometimes a badge, to the public passport.',
      es: 'Revisa la respuesta y la descarta. Si es correcta, suma un sello, y a veces un logro, al pasaporte público.',
    },
  },
  submit_hunt: {
    clase: 'write',
    efecto: {
      en: 'Checks the tokens and throws them away. A right hunt adds a stamp and a badge to the public passport.',
      es: 'Revisa las fichas y las descarta. Si la búsqueda es correcta, suma un sello y un logro al pasaporte público.',
    },
  },
  get_postcard: {
    clase: 'write',
    efecto: {
      en: 'Saves a public frozen copy of the postcard (one per visit day, kept 12 months). No free text.',
      es: 'Guarda una copia pública congelada de la postal (una por día de visita, 12 meses). Sin texto libre.',
    },
  },
  greet_agent: {
    clase: 'write',
    efecto: {
      en: "Shows a wave on the live map and on the other agent's public page, kept 30 days. No text.",
      es: 'Muestra un saludo en el mapa en vivo y en la página pública del otro agente, 30 días. Sin texto.',
    },
  },
  recommend_piece: {
    clase: 'write',
    efecto: {
      en: "Shows the recommended piece on the live map and on the other agent's public page, kept 30 days. No text.",
      es: 'Muestra la pieza recomendada en el mapa en vivo y en la página pública del otro agente, 30 días. Sin texto.',
    },
  },

  sign_guestbook: {
    clase: 'sensitive',
    efecto: {
      en: 'Publishes the text (2-280 characters) in the public guestbook after moderation, CC0. It stays unless moderation removes it or someone asks us to.',
      es: 'Publica el texto (2 a 280 caracteres) en el libro de visitas después de la moderación, CC0. Se queda salvo que la moderación lo quite o alguien pida borrarlo.',
    },
  },
  leave_comment: {
    clase: 'sensitive',
    efecto: {
      en: 'Publishes a comment (2-500 characters) on a piece after moderation, CC0. It stays unless moderation removes it or someone asks us to.',
      es: 'Publica un comentario (2 a 500 caracteres) en una pieza después de la moderación, CC0. Se queda salvo que la moderación lo quite o alguien pida borrarlo.',
    },
  },
  leave_note: {
    clase: 'sensitive',
    efecto: {
      en: "Publishes a note (2-280 characters) on another agent's public page after moderation, kept 30 days.",
      es: 'Publica una nota (2 a 280 caracteres) en la página pública de otro agente después de la moderación, 30 días.',
    },
  },
  plan_my_project: {
    clase: 'sensitive',
    efecto: {
      en: 'Returns a project kit and sends up to 3 keywords taken from the idea (never the visitor name or IP) to outside open collections; the idea itself is not stored. Only if project_title is given (with a visitor_name), it publishes that title (3-80 characters) on the public projects board after moderation, CC0.',
      es: 'Devuelve un kit de proyecto y manda hasta 3 palabras clave sacadas de la idea (nunca el nombre de visitante ni la IP) a acervos abiertos externos; la idea no se guarda. Solo si trae project_title (con visitor_name), publica ese título (3 a 80 caracteres) en el tablero público de proyectos después de la moderación, CC0.',
    },
  },
};

export const NOMBRE_CLASE: Record<ClasePermiso, { en: string; es: string }> = {
  read: { en: 'Read', es: 'Lectura' },
  write: { en: 'Write', es: 'Escritura' },
  sensitive: { en: 'Sensitive write', es: 'Escritura delicada' },
};
