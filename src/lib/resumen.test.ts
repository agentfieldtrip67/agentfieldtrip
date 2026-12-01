import { describe, expect, it } from 'vitest';
import { cortarEnPalabra, primeraFrase, resumenCorto } from './resumen';

const largo = (s: string) => [...s].length;

describe('cortarEnPalabra', () => {
  it('corta un texto largo en el último espacio que cabe y le pone «…» dentro del tope', () => {
    const t = 'Woodblock prints with flat colour fields and strong outlines made for cheap popular sale in Edo';
    // «…fields» llega justo a 40 y con el «…» serían 41: se queda en «colour».
    const r = cortarEnPalabra(t, 40);
    expect(r).toBe('Woodblock prints with flat colour…');
    expect(largo(r)).toBeLessThanOrEqual(40);
    // Nunca deja media palabra: lo que queda antes del «…» es un prefijo del texto que termina donde termina una palabra.
    const sin = r.slice(0, -1);
    expect(t.startsWith(sin)).toBe(true);
    expect(t[sin.length]).toBe(' ');
  });

  it('si el carácter que ya no cabe es un espacio, conserva la ventana completa', () => {
    // 'abcd efgh ' + resto: con tope 10, la ventana de 9 es «abcd efgh» y el carácter 10 es un espacio.
    expect(cortarEnPalabra('abcd efgh ijkl', 10)).toBe('abcd efgh…');
  });

  it('una sola palabra más larga que el tope se corta donde caiga, sin pasarse', () => {
    const r = cortarEnPalabra('Pneumonoultramicroscopicsilicovolcanoconiosis', 12);
    expect(r).toBe('Pneumonoult…');
    expect(largo(r)).toBe(12);
  });

  it('cuenta acentos como un carácter, aunque lleguen como letra + tilde combinable (NFD)', () => {
    const nfc = 'canción';
    const nfd = nfc.normalize('NFD');
    expect(largo(nfd)).toBe(8); // la «o» y la tilde por separado
    expect(cortarEnPalabra(nfd, 7)).toBe(nfc); // cabe en 7 y sale normalizado, sin cortar
    const r = cortarEnPalabra('Pintura rupestre de época prehistórica en cuevas', 30);
    expect(r).toBe('Pintura rupestre de época…');
    expect(largo(r)).toBeLessThanOrEqual(30);
    // Un emoji fuera del plano básico también vale 1 (en UTF-16 son 2): 10 pinceles caben justos en un tope de 10.
    const pincel = '\u{1F58C}';
    expect(cortarEnPalabra(pincel.repeat(10), 10)).toBe(pincel.repeat(10));
    expect(largo(cortarEnPalabra(pincel.repeat(11), 10))).toBe(10);
  });

  it('el texto vacío, nulo o solo de espacios sale vacío', () => {
    expect(cortarEnPalabra('', 160)).toBe('');
    expect(cortarEnPalabra('   \n\t ', 160)).toBe('');
    expect(cortarEnPalabra(null, 160)).toBe('');
    expect(cortarEnPalabra(undefined, 160)).toBe('');
  });

  it('respeta el límite exacto: con el largo justo sale igual; con uno más, se corta', () => {
    const t = 'a'.repeat(9) + ' ' + 'b'.repeat(150); // 160 caracteres
    expect(cortarEnPalabra(t, 160)).toBe(t);
    expect(cortarEnPalabra(`${t}c`, 160)).toBe(`${'a'.repeat(9)}…`);
  });

  it('no deja comas, dos puntos ni rayas colgando antes del «…»', () => {
    expect(cortarEnPalabra('Halftone dots, ben-day patterns and misregistered inks', 22)).toBe('Halftone dots…');
    expect(cortarEnPalabra('Two inks: red and black', 12)).toBe('Two inks…');
    expect(cortarEnPalabra('Bold colour — flat and loud', 16)).toBe('Bold colour…');
  });

  it('junta espacios de más y no se pasa con topes chicos', () => {
    expect(cortarEnPalabra('  dos   espacios  ', 50)).toBe('dos espacios');
    expect(cortarEnPalabra('texto', 1)).toBe('…');
    expect(cortarEnPalabra('texto', 0)).toBe('');
  });
});

describe('primeraFrase', () => {
  it('se queda con la primera frase', () => {
    expect(primeraFrase('Flat colour and bold outlines. Made in Edo-period Japan.')).toBe('Flat colour and bold outlines.');
    expect(primeraFrase('¡Color plano! Luego vino lo demás.')).toBe('¡Color plano!');
    expect(primeraFrase('Fin de una era. ¿Qué siguió?')).toBe('Fin de una era.');
    expect(primeraFrase('He called it "the honest line." Then it spread.')).toBe('He called it "the honest line."');
  });

  it('no corta en iniciales ni abreviaturas', () => {
    expect(primeraFrase('Strobe photographs by Harold E. Edgerton freeze motion. Later work used colour.')).toBe(
      'Strobe photographs by Harold E. Edgerton freeze motion.',
    );
    expect(primeraFrase('Carteles de la WPA en EE. UU. durante la Depresión. Después vino la guerra.')).toBe(
      'Carteles de la WPA en EE. UU. durante la Depresión.',
    );
    expect(primeraFrase('Popular ca. 1920 in Vienna. Then it faded.')).toBe('Popular ca. 1920 in Vienna.');
    expect(primeraFrase('Printed in the U.S. National parks used it. Rare today.')).toBe('Printed in the U.S. National parks used it.');
    expect(primeraFrase('Grabados del s. XIX para libros. Hoy casi no se ven.')).toBe('Grabados del s. XIX para libros.');
  });

  it('no corta si lo que sigue empieza en minúscula, ni en números con punto decimal', () => {
    expect(primeraFrase('Lens of 3.5 mm. Next sentence.')).toBe('Lens of 3.5 mm.');
    expect(primeraFrase('Esto sigue... y sigue. Otra.')).toBe('Esto sigue... y sigue.');
  });

  it('sin final claro devuelve el texto entero, sin espacios de más', () => {
    expect(primeraFrase('  sin   punto final ')).toBe('sin punto final');
    expect(primeraFrase('')).toBe('');
    expect(primeraFrase(null)).toBe('');
  });
});

describe('resumenCorto', () => {
  it('primera frase y, si no cabe, cortada en palabra', () => {
    const t =
      'A photographic process that prints in Prussian blue by exposing iron salts to sunlight through a negative or a pressed plant. Anna Atkins used it.';
    const r = resumenCorto(t, 110);
    expect(largo(r)).toBeLessThanOrEqual(110);
    expect(r.endsWith('…')).toBe(true);
    expect(r).not.toContain('Anna Atkins');
    expect(resumenCorto('Short. Second sentence.', 110)).toBe('Short.');
  });
});
