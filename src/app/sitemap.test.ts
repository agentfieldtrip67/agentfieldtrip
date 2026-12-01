import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/datos', () => ({
  SITIO: 'https://x.test',
  salas: () => [{ id: 's1', abre: '2026-11-09' }],
  estilos: () => [{ id: 'e1' }, { id: 'e2' }],
  piezasMini: () => [{ id: 'p1' }, { id: 'p2' }],
}));
vi.mock('@/components/LegalDatos', () => ({ DOCUMENTOS: [], VIGENTE: '2026-01-01' }));
const fechas = vi.hoisted(() => ({ leer: vi.fn() }));
vi.mock('@/lib/fechas', () => ({ leerFechas: fechas.leer }));
vi.mock('@/lib/blog', () => ({
  notas: () => [{ slug: 'nota-nueva', fecha: '2026-11-20', actualizada: null }, { slug: 'nota-corregida', fecha: '2026-11-01', actualizada: '2026-11-15' }],
}));

import sitemap from './sitemap';

describe('sitemap: lastmod de piezas y estilos', () => {
  it('pone lastModified a los que tienen fecha y deja sin él a los demás', () => {
    fechas.leer.mockReturnValue({ piezas: { p1: '2026-11-05' }, estilos: { e1: '2026-11-06' } });
    const por = Object.fromEntries(sitemap().map((e) => [e.url, e.lastModified]));
    expect(por['https://x.test/pieces/p1']).toBe('2026-11-05');
    expect(por['https://x.test/pieces/p2']).toBeUndefined();
    expect(por['https://x.test/styles/e1']).toBe('2026-11-06');
    expect(por['https://x.test/styles/e2']).toBeUndefined();
    expect(por['https://x.test/rooms/s1']).toBe('2026-11-09'); // las salas no cambian
  });

  it('el blog entra con su índice y cada nota con la fecha de su último cambio real', () => {
    fechas.leer.mockReturnValue({ piezas: {}, estilos: {} });
    const por = Object.fromEntries(sitemap().map((e) => [e.url, e.lastModified]));
    expect(Object.keys(por)).toContain('https://x.test/blog');
    expect(por['https://x.test/blog/nota-nueva']).toBe('2026-11-20');
    expect(por['https://x.test/blog/nota-corregida']).toBe('2026-11-15');
  });

  it('sin registro de fechas no rompe: todo sale como antes, sin lastmod', () => {
    fechas.leer.mockReturnValue({ piezas: {}, estilos: {} });
    const e = sitemap().filter((x) => /\/(pieces|styles)\//.test(x.url));
    expect(e).toHaveLength(4);
    expect(e.every((x) => x.lastModified === undefined)).toBe(true);
  });
});
