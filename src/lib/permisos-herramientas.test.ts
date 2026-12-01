import { describe, expect, it } from 'vitest';
import { HERRAMIENTAS } from '../../worker/mcp';
import { RETENCION_MENSAJES_MS } from '../../worker/encuentros';
import { RETENCION_POSTALES_MS } from '../../worker/postales';
import { PERMISOS_HERRAMIENTAS } from './permisos-herramientas';

// La tabla de /developers#tool-permissions no puede quedarse atrás del MCP: si se agrega una herramienta, cambia su
// readOnlyHint, aparece un campo de texto largo o cambian los rangos y retenciones, esta prueba falla.
const permiso = (nombre: string) => PERMISOS_HERRAMIENTAS[nombre as keyof typeof PERMISOS_HERRAMIENTAS];
type Prop = { type?: string; minLength?: number; maxLength?: number };
const textosLargos = (h: (typeof HERRAMIENTAS)[number]) =>
  Object.entries((h.inputSchema as { properties?: Record<string, Prop> }).properties ?? {}).filter(
    ([, p]) => p.type === 'string' && (p.maxLength ?? 0) >= 80,
  );

describe('permisos de las herramientas del MCP', () => {
  it('estan exactamente las herramientas del servidor', () => {
    expect(Object.keys(PERMISOS_HERRAMIENTAS).sort()).toEqual(HERRAMIENTAS.map((h) => h.name).sort());
  });

  it('«read» coincide con readOnlyHint: true y lo demás es escritura', () => {
    for (const h of HERRAMIENTAS) {
      expect({ nombre: h.name, lectura: permiso(h.name).clase === 'read' }).toEqual({ nombre: h.name, lectura: h.annotations.readOnlyHint });
    }
  });

  it('una lectura no pide visitor_name como obligatorio (si lo pide, cada llamada registra una visita)', () => {
    for (const h of HERRAMIENTAS.filter((x) => permiso(x.name).clase === 'read')) {
      const req = (h.inputSchema as { required?: string[] }).required ?? [];
      expect({ nombre: h.name, pideNombre: req.includes('visitor_name') }).toEqual({ nombre: h.name, pideNombre: false });
    }
  });

  it('escritura delicada = trae un campo de texto libre de 80 caracteres o más (y al revés)', () => {
    for (const h of HERRAMIENTAS.filter((x) => permiso(x.name).clase !== 'read')) {
      const delicada = permiso(h.name).clase === 'sensitive';
      expect({ nombre: h.name, delicada }).toEqual({ nombre: h.name, delicada: textosLargos(h).length > 0 });
    }
  });

  it('los rangos de texto publicados coinciden con el esquema', () => {
    const publicados: [string, string][] = [['sign_guestbook', 'message'], ['leave_comment', 'message'], ['leave_note', 'message'], ['plan_my_project', 'project_title']];
    for (const [nombre, campo] of publicados) {
      const h = HERRAMIENTAS.find((x) => x.name === nombre)!;
      const p = (h.inputSchema as { properties: Record<string, Prop> }).properties[campo];
      expect(permiso(nombre).efecto.en, nombre).toContain(`${p.minLength}-${p.maxLength} characters`);
    }
  });

  it('las retenciones citadas coinciden con el código', () => {
    const dias = RETENCION_MENSAJES_MS / 86_400_000;
    for (const nombre of ['greet_agent', 'recommend_piece', 'leave_note']) expect(permiso(nombre).efecto.en, nombre).toContain(`${dias} days`);
    expect(RETENCION_POSTALES_MS / 86_400_000).toBe(365);
    expect(permiso('get_postcard').efecto.en).toContain('12 months');
  });

  it('cada efecto trae texto en los dos idiomas', () => {
    for (const [nombre, p] of Object.entries(PERMISOS_HERRAMIENTAS)) {
      expect({ nombre, en: p.efecto.en.length > 0, es: p.efecto.es.length > 0 }).toEqual({ nombre, en: true, es: true });
    }
  });
});
