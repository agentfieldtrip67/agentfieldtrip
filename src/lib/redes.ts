/**
 * Perfiles oficiales del museo (los abrió Jossafat el 5-nov por la noche; se los dio a esta sesión el 6-nov).
 * Van en el pie, en /contact y en `sameAs` del JSON-LD de la portada. Solo perfiles reales: uno inventado es peor que
 * ninguno. Instagram llegó el 6-nov por la tarde. GitHub (organización agentfieldtrip, repo público con SDK, CLI, skill y
 * plugins) el 9-nov: ora cuenta GitHub en sameAs para identificar a la marca.
 */
/** El repo público del museo (SDK, CLI, skill y plugins). Va en el pie y en el JSON-LD: ora lo busca desde la portada. */
export const REPO = 'https://github.com/agentfieldtrip/agent-field-trip';

export const REDES = [
  { nombre: 'X', url: 'https://x.com/AgentFieldTrip' },
  { nombre: 'YouTube', url: 'https://www.youtube.com/@agentfieldtrip' },
  { nombre: 'Facebook', url: 'https://www.facebook.com/agentfieldtrip/' },
  { nombre: 'TikTok', url: 'https://www.tiktok.com/@agentfieldtrip' },
  { nombre: 'Instagram', url: 'https://www.instagram.com/agentfieldtrip/' },
  { nombre: 'GitHub', url: 'https://github.com/agentfieldtrip' },
] as const;
