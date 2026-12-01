import { describe, expect, it } from 'vitest';
import { cine } from './datos';
import { licenciaHttps } from './licencias';

describe('licenciaHttps', () => {
  it('sube a https las licencias de Creative Commons (las tres formas que trae /cinema)', () => {
    expect(licenciaHttps('http://creativecommons.org/publicdomain/zero/1.0/')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
    expect(licenciaHttps('http://creativecommons.org/publicdomain/mark/1.0/')).toBe('https://creativecommons.org/publicdomain/mark/1.0/');
    expect(licenciaHttps('http://www.creativecommons.org/licenses/by/4.0/')).toBe('https://www.creativecommons.org/licenses/by/4.0/');
    expect(licenciaHttps('HTTP://creativecommons.org')).toBe('https://creativecommons.org');
  });

  // Verificación del 22-nov: creativecommons.org manda la forma vieja «/licenses/publicdomain/zero/1.0/» (3 películas
  // con la ficha «CC0-1.0») a la certificación de dominio público que CC ya retiró (301), no a CC0.
  it('la forma vieja de CC0 apunta a la escritura de CC0, que es lo que dice la ficha', () => {
    expect(licenciaHttps('http://creativecommons.org/licenses/publicdomain/zero/1.0/')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
    expect(licenciaHttps('https://www.creativecommons.org/licenses/publicdomain/zero/1.0')).toBe('https://www.creativecommons.org/publicdomain/zero/1.0');
    expect(licenciaHttps('http://creativecommons.org/licenses/publicdomain/zero/1.0/deed.es')).toBe('https://creativecommons.org/publicdomain/zero/1.0/deed.es');
    // Las demás licencias viejas no se adivinan: salen como vienen, con https.
    expect(licenciaHttps('http://creativecommons.org/licenses/publicdomain/')).toBe('https://creativecommons.org/licenses/publicdomain/');
    expect(licenciaHttps('http://creativecommons.org/licenses/publicdomain/zero/1.01/')).toBe('https://creativecommons.org/licenses/publicdomain/zero/1.01/');
  });

  it('deja igual lo que ya es https y cualquier otro dominio', () => {
    expect(licenciaHttps('https://creativecommons.org/publicdomain/zero/1.0/')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
    expect(licenciaHttps('http://archive.org/details/x')).toBe('http://archive.org/details/x');
    expect(licenciaHttps('http://creativecommons.org.example.com/x')).toBe('http://creativecommons.org.example.com/x');
    expect(licenciaHttps('http://notcreativecommons.org/x')).toBe('http://notcreativecommons.org/x');
    expect(licenciaHttps('http://creativecommons.org:8080/x')).toBe('http://creativecommons.org:8080/x');
  });

  it('vacío o nulo sale vacío', () => {
    expect(licenciaHttps('')).toBe('');
    expect(licenciaHttps(null)).toBe('');
    expect(licenciaHttps(undefined)).toBe('');
  });

  // Con los datos reales (contenido/export/cine.json, fuera de git): ninguna licencia de Creative Commons queda en http.
  const pelis = cine();
  it.skipIf(pelis.length === 0)('ninguna de las películas exportadas queda con una licencia de Creative Commons en http', () => {
    const http = pelis.map((p) => licenciaHttps(p.licencia_url)).filter((u) => /^http:\/\/(www\.)?creativecommons\.org/i.test(u));
    expect(http).toEqual([]);
  });

  it.skipIf(pelis.length === 0)('ninguna película enlaza la forma vieja de CC0, que redirige a una herramienta retirada', () => {
    expect(pelis.map((p) => licenciaHttps(p.licencia_url)).filter((u) => /\/licenses\/publicdomain\/zero\//i.test(u))).toEqual([]);
  });
});
