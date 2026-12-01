import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AtlasIndice } from '../components/AtlasIndice';
import { entradasAtlas, TOPE_RESUMEN, type EntradaAtlas } from './atlas';
import { estilos, type EstiloIndice } from './datos';

const largo = (s: string) => [...s].length;

const estilo = (cambios: Partial<EstiloIndice> = {}): EstiloIndice => ({
  id: 'cyanotype',
  nombre: { en: 'Cyanotype', es: 'Cianotipia' },
  categoria: 'photography',
  epoca: '1842',
  origen: 'England',
  poco_usado: 3,
  paleta: ['#0b3d91', '#f4efe4'],
  resumen: { en: 'Prussian blue prints made with sunlight. Anna Atkins used it.', es: 'Copias en azul de Prusia hechas con sol. Anna Atkins la usó.' },
  n_ejemplos: 2,
  ...cambios,
});

/**
 * Lo que la lista suma a /styles: su HTML y sus props dentro de la carga de RSC, que Next mete en la página como texto
 * JSON escapado dentro de un <script> (comillas con diagonal y <, >, & como <, >, &).
 */
function pesoLista(entradas: EntradaAtlas[]) {
  const html = Buffer.byteLength(renderToStaticMarkup(createElement(AtlasIndice, { estilos: entradas })));
  const props = JSON.stringify(JSON.stringify({ estilos: entradas })).replace(/[<>&]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`);
  return { html, rsc: Buffer.byteLength(props) };
}

/**
 * Lo que pesa /styles sin la lista. Medido el 22-nov-2026 en out/styles.html (build del 21-nov): unos 49,500 bytes (HTML
 * de fuera de la lista 18,995 + RSC sin la lista 27,887 decodificados × 1.094 de escape). Se deja margen para el
 * encabezado y el pie, que siguen creciendo.
 */
const RESTO_DE_LA_PAGINA = 60_000;
const META = 400_000;

describe('entradasAtlas', () => {
  it('lleva nombre y primera frase, cortada en palabra dentro del tope', () => {
    const largoEn = `${'Woodcut '.repeat(30).trim()}. Second sentence.`;
    const [entrada] = entradasAtlas([estilo({ resumen: { en: largoEn, es: 'Corto. Otra frase.' } })]);
    const [id, nombreEn, nombreEs, resumenEn, resumenEs] = entrada;
    expect([id, nombreEn, nombreEs]).toEqual(['cyanotype', 'Cyanotype', 'Cianotipia']);
    expect(largo(resumenEn)).toBeLessThanOrEqual(TOPE_RESUMEN);
    expect(resumenEn.endsWith('Woodcut…')).toBe(true);
    expect(resumenEs).toBe('Corto.');
  });

  it('el tope no pasa de los 160 caracteres que pidió la tarea', () => {
    expect(TOPE_RESUMEN).toBeLessThanOrEqual(160);
  });

  it('no repite el español cuando es igual al inglés y usa el otro idioma si uno viene vacío', () => {
    const [igual] = entradasAtlas([estilo({ nombre: { en: 'Ukiyo-e', es: 'Ukiyo-e' }, resumen: { en: 'Same text.', es: 'Same text.' } })]);
    expect(igual).toEqual(['cyanotype', 'Ukiyo-e', '', 'Same text.', '']);
    const [sinIngles] = entradasAtlas([estilo({ resumen: { en: '', es: 'Solo en español. Otra.' } })]);
    expect(sinIngles[3]).toBe('Solo en español.');
    expect(sinIngles[4]).toBe('');
    const [vacio] = entradasAtlas([estilo({ resumen: { en: '', es: '' } })]);
    expect(vacio.slice(3)).toEqual(['', '']);
  });
});

describe('AtlasIndice', () => {
  it('pinta por estilo un enlace a su ficha con el nombre en los dos idiomas y la frase corta, sin el texto completo', () => {
    const html = renderToStaticMarkup(createElement(AtlasIndice, { estilos: entradasAtlas([estilo()]) }));
    expect(html).toContain('<a href="/styles/cyanotype">');
    expect(html).toContain('<h3 lang="en" class="bi">Cyanotype</h3><h3 lang="es" class="bi">Cianotipia</h3>');
    expect(html).toContain('<p lang="en" class="bi">Prussian blue prints made with sunlight.</p>');
    expect(html).toContain('<p lang="es" class="bi">Copias en azul de Prusia hechas con sol.</p>');
    expect(html).not.toContain('Anna Atkins');
    expect(html).not.toContain('#0b3d91'); // la paleta vive en /styles/<id>
  });

  it('con el resumen igual en los dos idiomas pinta un solo párrafo y el nombre dos veces', () => {
    const html = renderToStaticMarkup(createElement(AtlasIndice, { estilos: [['ukiyo-e', 'Ukiyo-e', '', 'Same text.', '']] }));
    expect(html).toContain('<h3 lang="en" class="bi">Ukiyo-e</h3><h3 lang="es" class="bi">Ukiyo-e</h3><p>Same text.</p>');
    expect(html.match(/<p/g)).toHaveLength(1);
  });

  it('sin resumen no deja un párrafo vacío', () => {
    const html = renderToStaticMarkup(createElement(AtlasIndice, { estilos: [['x', 'X', '', '', '']] }));
    expect(html).not.toContain('<p');
  });
});

// Con el atlas real (contenido/export/estilos.json, fuera de git). La comprobación de la página construida está en
// tests/revision-visual.spec.ts; esta avisa antes del build si la lista vuelve a crecer.
const reales = estilos();
describe.skipIf(reales.length === 0)('presupuesto de /styles con el atlas real', () => {
  it(`la lista más el resto de la página quedan debajo de ${META} bytes`, () => {
    const { html, rsc } = pesoLista(entradasAtlas(reales));
    const detalle = `${reales.length} estilos: lista HTML ${html} + RSC ${rsc} + resto ${RESTO_DE_LA_PAGINA}; baja TOPE_RESUMEN o pagina /styles`;
    expect(html + rsc + RESTO_DE_LA_PAGINA, detalle).toBeLessThan(META);
  });

  it('ningún resumen pasa del tope ni corta una palabra a la mitad', () => {
    const entradas = entradasAtlas(reales);
    reales.forEach((e, i) => {
      const [, , , en, es] = entradas[i];
      const pares: [string, string][] = [[en, e.resumen.en || e.resumen.es], [es, e.resumen.es || e.resumen.en]];
      for (const [corto, texto] of pares) {
        if (!corto) continue; // español igual al inglés
        expect(largo(corto), e.id).toBeLessThanOrEqual(TOPE_RESUMEN);
        if (!corto.endsWith('…')) continue;
        const antes = corto.slice(0, -1);
        const completo = texto.normalize('NFC').replace(/\s+/g, ' ').trim();
        expect(completo.startsWith(antes), corto).toBe(true);
        // Lo que seguía en el texto completo es un espacio o un signo que se quitó, nunca una letra ni un número.
        expect(/[\p{L}\p{N}]/u.test(completo[antes.length] ?? ''), corto).toBe(false);
      }
    });
  });
});
