import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { leerFechas } from './fechas';

describe('leerFechas', () => {
  it('lee la fecha de piezas y estilos del registro', () => {
    const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'fechas-')), 'fechas.json');
    writeFileSync(f, JSON.stringify({ piezas: { p1: { hash: 'h', fecha: '2026-11-05' } }, estilos: { e1: { hash: 'h', fecha: '2026-11-06' } } }));
    expect(leerFechas(f)).toEqual({ piezas: { p1: '2026-11-05' }, estilos: { e1: '2026-11-06' } });
  });

  it('si el archivo no existe o está roto devuelve vacío, sin lanzar', () => {
    const d = mkdtempSync(path.join(os.tmpdir(), 'fechas-'));
    expect(leerFechas(path.join(d, 'no-existe.json'))).toEqual({ piezas: {}, estilos: {} });
    const roto = path.join(d, 'roto.json');
    writeFileSync(roto, '{no es json');
    expect(leerFechas(roto)).toEqual({ piezas: {}, estilos: {} });
  });

  it('ignora entradas sin fecha con forma de AAAA-MM-DD', () => {
    const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'fechas-')), 'fechas.json');
    writeFileSync(f, JSON.stringify({ piezas: { a: { fecha: 'ayer' }, b: { fecha: '2026-11-01' }, c: null } }));
    expect(leerFechas(f)).toEqual({ piezas: { b: '2026-11-01' }, estilos: {} });
  });
});
