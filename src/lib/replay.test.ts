import { describe, expect, it } from 'vitest';
import { faseDe, presentesEn, sanearReplay, REPLAY_SEGUNDOS, type ReplayDatos } from './replay';

const T = Date.UTC(2026, 10, 10, 0, 0, 0); // fin de la ventana
const H = 3_600_000;
const datos = (agentes: ReplayDatos['agentes']): ReplayDatos => ({ t: new Date(T).toISOString(), ventana_horas: 24, agentes });
const ag = (id: string, pasos: [string, number][]) => ({
  id, nombre: id, familia: 'curl', semilla: id, pasos: pasos.map(([zona, hace]) => ({ zona, t: new Date(T - hace * H).toISOString() })),
});

describe('repetición: quién está en cada momento de las 24 horas comprimidas', () => {
  it('la fase 0 es el inicio de la ventana y 1 el final', () => {
    const d = datos([ag('a', [['cine', 24], ['tienda', 12]])]);
    expect(presentesEn(d, 0).map((p) => p.zona)).toEqual(['cine']);
    expect(presentesEn(d, 0.49).map((p) => p.zona)).toEqual(['cine']);
    expect(presentesEn(d, 0.51).map((p) => p.zona)).toEqual(['tienda']);
  });

  it('antes de su primer paso no está, y se va un rato después de su último paso', () => {
    const d = datos([ag('a', [['cine', 12]])]);
    expect(presentesEn(d, 0.25)).toEqual([]);
    expect(presentesEn(d, 0.5).length).toBe(1);
    expect(presentesEn(d, 0.6)).toEqual([]); // 2.4 h después: ya se fue
  });

  it('un agente de un solo paso se ve unos segundos del minuto', () => {
    const d = datos([ag('a', [['cine', 12]])]);
    const vistos = Array.from({ length: 600 }, (_, i) => presentesEn(d, i / 600).length).filter(Boolean).length;
    expect((vistos / 600) * REPLAY_SEGUNDOS).toBeGreaterThan(3);
    expect((vistos / 600) * REPLAY_SEGUNDOS).toBeLessThan(6);
  });

  it('faseDe da vueltas cada REPLAY_SEGUNDOS', () => {
    expect(faseDe(0)).toBe(0);
    expect(faseDe(REPLAY_SEGUNDOS * 500)).toBeCloseTo(0.5, 5);
    expect(faseDe(REPLAY_SEGUNDOS * 1000 + 1)).toBeLessThan(0.001);
  });
});

describe('sanearReplay: pasos de la misma hora', () => {
  it('se reparten parejo dentro de la hora, sin cambiar el orden', () => {
    const h = new Date(T - 5 * H).toISOString();
    const mk = (zona: string, t: string) => ({ zona, t });
    const d = sanearReplay({ t: new Date(T).toISOString(), agentes: [{ id: 'a', nombre: 'A', familia: 'f', semilla: 'a', pasos: [mk('cine', h), mk('tienda', h), mk('taller', h), mk('plaza', h), mk('cine', new Date(T - 4 * H).toISOString())] }] });
    const ts = d!.agentes[0].pasos.map((p) => Date.parse(p.t) - (T - 5 * H));
    expect(d!.agentes[0].pasos.map((p) => p.zona)).toEqual(['cine', 'tienda', 'taller', 'plaza', 'cine']);
    expect(ts.slice(0, 4)).toEqual([0, H / 4, H / 2, (3 * H) / 4]);
    expect(ts[4]).toBe(H);
  });
});

describe('sanearReplay: lo que manda el servidor se trata como dato', () => {
  it('acepta la forma buena y descarta zonas desconocidas y pasos mal formados', () => {
    const d = sanearReplay({
      t: new Date(T).toISOString(), ventana_horas: 24,
      agentes: [{ id: 'a', nombre: 'Ana', familia: 'curl', semilla: 'a', pasos: [{ zona: 'cine', t: new Date(T).toISOString() }, { zona: '<script>', t: 'x' }, 7] }],
    });
    expect(d!.agentes[0].pasos.map((p) => p.zona)).toEqual(['cine']);
  });
  it('devuelve null con basura y recorta el nombre', () => {
    expect(sanearReplay(null)).toBeNull();
    expect(sanearReplay({ agentes: 'no' })).toBeNull();
    const d = sanearReplay({ t: new Date(T).toISOString(), agentes: [{ id: 'a', nombre: 'x'.repeat(500), familia: 'f', semilla: 'a', pasos: [{ zona: 'plaza', t: new Date(T).toISOString() }] }] });
    expect(d!.agentes[0].nombre.length).toBeLessThanOrEqual(60);
  });
  it('descarta agentes sin pasos válidos', () => {
    const d = sanearReplay({ t: new Date(T).toISOString(), agentes: [{ id: 'a', nombre: 'A', familia: 'f', semilla: 'a', pasos: [] }] });
    expect(d!.agentes).toEqual([]);
  });
});
