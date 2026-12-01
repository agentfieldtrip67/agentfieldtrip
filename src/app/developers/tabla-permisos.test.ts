import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { htmlAMarkdown } from '../../lib/html-a-md';
import { PERMISOS_HERRAMIENTAS } from '../../lib/permisos-herramientas';

// vitest no resuelve el alias «@/»: se apunta a los módulos reales, igual que en src/components/cine-y-carteles.test.ts.
vi.mock('@/components/Enlace', async () => await import('../../components/Enlace'));
vi.mock('@/components/Bi', async () => await import('../../components/Bi'));
vi.mock('@/components/Documentacion', async () => await import('../../components/Documentacion'));
vi.mock('@/components/Copiar', async () => await import('../../components/Copiar'));
vi.mock('@/components/LegalDatos', async () => await import('../../components/LegalDatos'));
vi.mock('@/lib/lenguaje-codigo', async () => await import('../../lib/lenguaje-codigo'));
vi.mock('@/lib/datos', async () => await import('../../lib/datos'));
vi.mock('@/lib/permisos-herramientas', async () => await import('../../lib/permisos-herramientas'));

import Desarrolladores from './page';

const html = renderToStaticMarkup(createElement(Desarrolladores));
const seccion = html.slice(html.indexOf('id="tool-permissions"'), html.indexOf('id="look-first"'));

// Revisión visual del 22-nov (tests/revision-visual.spec.ts, «desarrolladores a 375 px»): la tabla de permisos medía
// 400 px y desbordaba la página 41 px, porque nombres como search_open_collections no tenían dónde partirse.
describe('/developers#tool-permissions en celular', () => {
  it('la sección existe y trae su tabla', () => {
    expect(seccion.length).toBeGreaterThan(0);
    expect(seccion).toContain('<table');
  });

  it('la tabla se desplaza dentro de su propia caja (enfocable y con nombre), no la página', () => {
    const caja = /<div class="([^"]*)"([^>]*)><table/.exec(seccion);
    expect(caja, 'la tabla debe ir sola dentro de un <div>').toBeTruthy();
    expect(caja![1].split(' ')).toContain('overflow-x-auto');
    expect(caja![2]).toMatch(/ tabindex="0"/);
    expect(caja![2]).toMatch(/ role="region"/);
    expect(caja![2]).toMatch(/ aria-label="[^"]+"/);
  });

  it('cada nombre de herramienta se puede partir después de cada «_»', () => {
    const nombres = Object.keys(PERMISOS_HERRAMIENTAS);
    expect(nombres).toContain('search_open_collections');
    for (const nombre of nombres) expect(seccion, nombre).toContain(`<code>${nombre.split('_').join('_<wbr/>')}</code>`);
  });

  it('el gemelo Markdown (scripts/paginas-md.mjs) sigue diciendo el nombre exacto, sin <wbr>', () => {
    const md = htmlAMarkdown(`<html><body><main>${html}</main></body></html>`, { ruta: '/developers' }) ?? '';
    expect(md).toContain('`search_open_collections`');
    expect(md).not.toContain('wbr');
  });
});
