import { describe, expect, it, vi } from 'vitest';

// Solo importa el `metadata` del layout y de /cinema: las fuentes y los componentes no entran (como en src/app/layout.test.ts).
vi.mock('next/font/google', () => ({ Bricolage_Grotesque: () => ({ variable: '' }), Newsreader: () => ({ variable: '' }) }));
vi.mock('@/components/Encabezado', () => ({ Encabezado: () => null }));
vi.mock('@/components/Pie', () => ({ Pie: () => null }));
vi.mock('@/components/HerramientasWebMcp', () => ({ HerramientasWebMcp: () => null }));
vi.mock('@/components/Bi', () => ({ Bi: () => null }));
vi.mock('@/components/CineLista', () => ({ CineLista: () => null }));
vi.mock('@/components/PortadaZona', () => ({ PortadaZona: () => null }));
vi.mock('@/lib/datos', async () => await import('../../lib/datos'));

import { metadata as raiz } from '../layout';
import { metadata } from './page';

describe('/cinema: título', () => {
  it('con la plantilla del layout queda entre 30 y 60 caracteres (auditoría SEO del 21-nov, hallazgo 8)', () => {
    const plantilla = (raiz.title as { template: string }).template;
    expect(plantilla).toContain('%s');
    const titulo = plantilla.replace('%s', String(metadata.title));
    expect(titulo).toMatch(/^Cinema/);
    expect(titulo.length).toBeGreaterThanOrEqual(30);
    expect(titulo.length).toBeLessThanOrEqual(60);
  });
});
