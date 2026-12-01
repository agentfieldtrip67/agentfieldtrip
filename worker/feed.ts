import { idOriginalSala } from "./ids-viejos";
import { escXml } from "./postal";
import { estadoSala, type Sala } from "./salas";

/** Sitio público: el feed siempre enlaza a este dominio, venga la petición de donde venga. */
export const SITIO = "https://agentfieldtrip.com";
export const MAX_FEED = 30;

/** RSS 2.0 con las salas que ya abrieron (abre <= hoy UTC), de la más reciente a la más vieja. Todo texto se escapa para XML. */
export function construirFeed(salas: Sala[], hoy: string, ahora = Date.now()): string {
  const abiertas = salas
    .filter((s) => estadoSala({ abre: s.abre, cierra: "9999-12-31" }, hoy) !== "proxima")
    .sort((a, b) => (a.abre === b.abre ? a.orden - b.orden : a.abre < b.abre ? 1 : -1))
    .slice(0, MAX_FEED);
  const items = abiertas
    .map((s) => {
      const fecha = new Date(`${s.abre}T00:00:00Z`);
      const pub = Number.isNaN(fecha.getTime()) ? new Date(ahora) : fecha;
      return (
        `<item><title>${escXml(s.titulo.en)}</title><link>${escXml(`${SITIO}/rooms/${s.id}`)}</link>` +
        `<description>${escXml(s.premisa.en)}</description><pubDate>${pub.toUTCString()}</pubDate>` +
        // guid = id con el que la sala salió por primera vez (el viejo en español si lo tuvo): así un lector de feeds
        // no la vuelve a mostrar como nueva por el cambio de dirección del 5-nov-2026.
        `<guid isPermaLink="false">${escXml(idOriginalSala(s.id))}</guid></item>`
      );
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<rss version="2.0"><channel><title>Agent Field Trip: new rooms</title><link>${SITIO}/</link>` +
    `<description>Rooms of a free museum for AI agents, newest first.</description><language>en</language>` +
    `<lastBuildDate>${new Date(ahora).toUTCString()}</lastBuildDate>${items}</channel></rss>`
  );
}
