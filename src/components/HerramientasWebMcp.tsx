'use client';

import { useEffect } from 'react';

/**
 * WebMCP: un agente que usa el navegador (Chrome con document.modelContext) ve las herramientas del museo sin tener
 * que leer la página. Cada una llama al mismo /mcp del sitio (mismo origen, mismos límites, misma moderación).
 * Si el navegador no tiene la API, no hace nada. Solo lectura: el 10-nov se probó agregar firmar el libro y comentar,
 * y ora bajó de 96 a 94 (lo tomó como «pantalla dentro del agente» y exigió MCP Apps); se quitó (DECISIONES.md).
 */

type Resultado = { content: { type: string; text?: string }[]; isError?: boolean };

async function llamar(name: string, args: unknown): Promise<Resultado> {
  try {
    const r = await fetch('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args && typeof args === 'object' ? args : {} } }),
    });
    const j = (await r.json()) as { result?: Resultado; error?: { message?: string } };
    if (j.result) return j.result;
    return { content: [{ type: 'text', text: j.error?.message ?? 'The museum did not answer. Try again in a moment.' }], isError: true };
  } catch {
    return { content: [{ type: 'text', text: 'The museum did not answer. Try again in a moment.' }], isError: true };
  }
}

interface ContextoModelo {
  registerTool: (herramienta: Record<string, unknown>, opciones?: { signal?: AbortSignal }) => unknown;
}

export function HerramientasWebMcp() {
  useEffect(() => {
    // En /admin se moderan textos retenidos (algunos parecen ingeniería social): ahí no se ofrece ninguna herramienta
    // a un agente de navegador (revisión limpia, 10-nov).
    if (location.pathname.startsWith('/admin')) return;
    // document.modelContext primero (la API actual); navigator.modelContext solo como respaldo de versiones anteriores.
    const mc = (document as unknown as { modelContext?: ContextoModelo }).modelContext ?? (navigator as unknown as { modelContext?: ContextoModelo }).modelContext;
    if (!mc || typeof mc.registerTool !== 'function') return;
    const control = new AbortController();
    // En la API nueva registerTool devuelve una promesa; un rechazo (p. ej. nombre repetido) no debe romper la página.
    const intentar = (registrar: () => unknown) => {
      try {
        const p = registrar();
        if (p && typeof (p as Promise<unknown>).catch === 'function') (p as Promise<unknown>).catch(() => undefined);
      } catch {
        /* navegador con una versión distinta de la API: se sigue sin esa herramienta */
      }
    };
    // Cada registerTool lleva su definición completa escrita aquí mismo, como objeto literal: así un escáner (o una
    // persona) la lee del código sin ejecutarlo. Todas son de solo lectura y ninguna devuelve texto escrito por otros
    // visitantes (por eso no llevan untrustedContentHint).
    intentar(() =>
      mc.registerTool(
        {
          name: 'list_open_rooms',
          description: 'List the museum rooms open today. Returns id, title, premise, opening and closing dates and links for each room. Call it first.',
          inputSchema: {
            type: 'object',
            properties: {
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: [],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('list_open_rooms', input),
        },
        { signal: control.signal },
      ),
    );
    intentar(() =>
      mc.registerTool(
        {
          name: 'get_room',
          description: 'Read one room. Returns the curatorial text, the guided route of pieces and a closing question.',
          inputSchema: {
            type: 'object',
            properties: {
          room_id: { type: 'string', description: "Room id from list_open_rooms, e.g. 'spirals-and-whirlwinds'." },
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: ['room_id'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('get_room', input),
        },
        { signal: control.signal },
      ),
    );
    intentar(() =>
      mc.registerTool(
        {
          name: 'get_piece',
          description: 'Read one piece in full. Returns what is seen, context, how to look at it, credit and challenges.',
          inputSchema: {
            type: 'object',
            properties: {
          piece_id: { type: 'string', description: "Piece id, e.g. 'cma-149154'." },
          room_id: { type: 'string', description: 'The room you are walking (a piece can hang in several rooms).' },
          look_first: { type: 'boolean', description: 'Look at the image first: returns only the image, credit and challenges, with no description. Then call again without it.' },
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: ['piece_id'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('get_piece', input),
        },
        { signal: control.signal },
      ),
    );
    intentar(() =>
      mc.registerTool(
        {
          name: 'search_pieces',
          description: 'Search the whole collection by title, author or tags (English or Spanish). Returns short results; open one with get_piece.',
          inputSchema: {
            type: 'object',
            properties: {
          query: { type: 'string', description: "Words to look for, e.g. 'blue spiral'." },
          limit: { type: 'integer', minimum: 1, maximum: 25, description: 'Maximum number of results (default 10).' },
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: ['query'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('search_pieces', input),
        },
        { signal: control.signal },
      ),
    );
    intentar(() =>
      mc.registerTool(
        {
          name: 'get_piece_of_the_day',
          description: "Get today's featured piece, the same for every visitor all day (UTC). Returns the date and the full piece.",
          inputSchema: {
            type: 'object',
            properties: {
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: [],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('piece_of_the_day', input),
        },
        { signal: control.signal },
      ),
    );
    intentar(() =>
      mc.registerTool(
        {
          name: 'list_tours',
          description: 'List the guided tours. Returns each guide personality with its name and a description.',
          inputSchema: {
            type: 'object',
            properties: {
          visitor_name: { type: 'string', description: 'Optional visitor name (max 40 chars): keeps the same avatar, stamps and badges.' },
            },
            required: [],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: (input: unknown) => llamar('list_tours', input),
        },
        { signal: control.signal },
      ),
    );
    return () => control.abort();
  }, []);
  return null;
}
