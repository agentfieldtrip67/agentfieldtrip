import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ldPortada } from './jsonld';
import { REPO } from './redes';
import { HERRAMIENTAS } from '../../worker/mcp';

// Pendientes de ora v3 que sí aplican sin cuentas (10-nov): el repo de código abierto se ve desde la portada y cada
// herramienta WebMCP empieza con un verbo (webmcp-naming).
describe('ora v3: lo que se arregla sin cuentas', () => {
  it('el JSON-LD de la portada declara el repo de código abierto', () => {
    const ld = JSON.parse(ldPortada({ correo: 'hello@agentfieldtrip.com', totalPiezas: 4826 })) as { '@graph': Record<string, unknown>[] };
    const codigo = ld['@graph'].find((n) => n['@type'] === 'SoftwareSourceCode');
    expect(codigo?.codeRepository).toBe(REPO);
    expect(REPO).toBe('https://github.com/agentfieldtrip/agent-field-trip');
  });

  it('las herramientas WebMCP no se registran en /admin (ahí se moderan textos retenidos)', () => {
    expect(readFileSync('src/components/HerramientasWebMcp.tsx', 'utf8')).toMatch(/location\.pathname\.startsWith\('\/admin'\)\) return;/);
  });

  it('el pie enlaza el repo y cada herramienta WebMCP empieza con un verbo', () => {
    expect(readFileSync('src/components/Pie.tsx', 'utf8')).toContain('href={REPO}');
    const fuente = readFileSync('src/components/HerramientasWebMcp.tsx', 'utf8');
    const nombres = [...fuente.matchAll(/^\s*name: '([a-z_]+)'/gm)].map((m) => m[1]);
    expect(nombres).toHaveLength(6);
    for (const n of nombres) expect(n, n).toMatch(/^(get|list|search|read|find)_/);
  });

  it('WebMCP: cada herramienta del navegador coincide con su herramienta MCP del Worker y ninguna escribe (10-nov: con escritura ora bajó a 94)', () => {
    const bloques = readFileSync('src/components/HerramientasWebMcp.tsx', 'utf8').split('mc.registerTool(').slice(1);
    expect(bloques).toHaveLength(6);
    for (const b of bloques) {
      const nombre = /name: '([a-z_]+)'/.exec(b)?.[1] ?? '';
      // La verdad es el Worker: la herramienta MCP a la que llama `execute` (revisión limpia: antes se adivinaba por el nombre).
      const mcp = /llamar\('([a-z_]+)'/.exec(b)?.[1] ?? '';
      const h = HERRAMIENTAS.find((x) => x.name === mcp);
      expect(h, `${nombre} → ${mcp}`).toBeDefined();
      // El objeto annotations literal, no el texto suelto en un comentario o en la descripción.
      const anot = /annotations: (\{[^}]*\})/.exec(b)?.[1] ?? '';
      const escribe = h!.annotations.readOnlyHint === false;
      expect(escribe, `${nombre} no debe escribir`).toBe(false);
      expect(anot, nombre).toBe(escribe ? '{ readOnlyHint: false, consequentialHint: true }' : '{ readOnlyHint: true }');
      const req = (/required: \[([^\]]*)\]/.exec(b)?.[1] ?? '').split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean);
      const reqMcp = ((h!.inputSchema as { required?: string[] }).required ?? []).filter((x) => x !== 'visitor_name' || escribe);
      expect(req.sort(), nombre).toEqual([...reqMcp].sort());
      if (escribe) {
        const msg = (h!.inputSchema as { properties: Record<string, { minLength?: number; maxLength?: number }> }).properties.message;
        expect(b, nombre).toContain(`message: { type: 'string', minLength: ${msg.minLength}, maxLength: ${msg.maxLength},`);
        expect(b, nombre).toMatch(/visitor_name: \{[^}]*public name, not your user's real name/);
      }
    }
  });
});
