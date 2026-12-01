import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Pelicula, SalaIndice } from '../lib/datos';

// vitest no resuelve el alias «@/»: se apunta a los módulos reales, igual que en src/app/layout.test.ts.
vi.mock('@/lib/licencias', async () => await import('../lib/licencias'));
vi.mock('@/lib/resumen', async () => await import('../lib/resumen'));
vi.mock('@/lib/datos', async () => await import('../lib/datos'));
vi.mock('@/lib/cartel', async () => await import('../lib/cartel'));
vi.mock('@/components/Enlace', async () => await import('./Enlace'));

import { BoletoSala } from './BoletoSala';
import { CineLista } from './CineLista';

const altDe = (html: string) => /<img[^>]* alt="([^"]*)"/.exec(html)?.[1];

const peli = (cambios: Partial<Pelicula> = {}): Pelicula => ({
  id: 'duck-and-cover',
  ia_id: 'DuckandC1951',
  titulo: 'Duck and Cover',
  anio: 1951,
  descripcion: 'Civil defense film for schools.',
  duracion: '9:15',
  temas: ['civil defense'],
  licencia: 'CC0 1.0',
  licencia_url: 'http://creativecommons.org/publicdomain/zero/1.0/',
  url_original: 'https://archive.org/details/DuckandC1951',
  miniatura: 'https://archive.org/services/img/DuckandC1951',
  fuente: 'Internet Archive',
  ...cambios,
});

describe('CineLista (/cinema)', () => {
  it('enlaza las licencias de Creative Commons por https, nunca por http', () => {
    const html = renderToStaticMarkup(
      createElement(CineLista, { pelis: [peli(), peli({ id: 'marca', licencia_url: 'http://creativecommons.org/publicdomain/mark/1.0/' })] }),
    );
    expect(html).toContain('href="https://creativecommons.org/publicdomain/zero/1.0/"');
    expect(html).toContain('href="https://creativecommons.org/publicdomain/mark/1.0/"');
    expect(html).not.toContain('href="http://creativecommons.org');
  });

  it('la miniatura dice qué es y de qué película', () => {
    const html = renderToStaticMarkup(createElement(CineLista, { pelis: [peli()] }));
    expect(altDe(html)).toBe('Thumbnail of the film “Duck and Cover”');
    expect(html).not.toContain('alt=""');
  });

  it('un título de Internet Archive con la descripción pegada no se vuelve un alt de 300 caracteres', () => {
    const titulo =
      'Emerald Ash Borer: The Green Menace This collaborative video tells the story of the perils of the Emerald Ash Borer and its impact on Ash trees. This program was funded by the USDA Forest Service.';
    const alt = altDe(renderToStaticMarkup(createElement(CineLista, { pelis: [peli({ titulo })] }))) ?? '';
    expect(alt.startsWith('Thumbnail of the film “Emerald Ash Borer: The Green Menace')).toBe(true);
    expect(alt.endsWith('…”')).toBe(true);
    expect([...alt].length).toBeLessThanOrEqual(125);
  });
});

const sala: SalaIndice = {
  id: 'blue-hour',
  orden: 4,
  tipo: 'visual',
  titulo: { en: 'The Blue Hour', es: 'La hora azul' },
  premisa: { en: 'Works painted in the last light.', es: 'Obras pintadas con la última luz.' },
  cartel: '/carteles/blue-hour.webp',
  abre: '2026-11-20',
  cierra: '2026-11-27',
  n: 12,
  portada: 'pieza-1',
};

describe('BoletoSala (portada, /rooms, zonas)', () => {
  it('el cartel dice qué es sin repetir el título de la sala, que ya se lee dentro del mismo enlace', () => {
    for (const grande of [false, true]) {
      const html = renderToStaticMarkup(createElement(BoletoSala, { s: sala, grande }));
      const alt = altDe(html);
      expect(alt).toBe('Room poster: abstract image made with AI');
      expect(alt).not.toMatch(/blue hour|hora azul/i);
      expect(html).toContain('>The Blue Hour<'); // el título sigue en el enlace, como texto
      expect(html).not.toContain('alt=""');
    }
  });
});
