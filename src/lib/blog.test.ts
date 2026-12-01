import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { feedAtom, gemeloMd, llmsBlog, NotaInvalida, notas, prepararCuerpo, revisarCuerpo, validarMeta } from './blog';

const base = {
  slug: 'una-nota',
  titulo: 'A note about agents',
  descripcion: 'What agents do when they open a page.',
  fecha: '2026-11-20',
  autor: 'Agent Field Trip',
  etiquetas: ['agents', 'llms.txt'],
  idioma: 'en',
  palabras: 1100,
  portada: { archivo: 'hero.jpg', alt: 'A painting of a road', ancho: 1600, alto: 840, credito: 'Cleveland Museum of Art, CC0' },
  revision: { puntaje: 93, fecha: '2026-11-20' },
};

const temporales: string[] = [];
function blogCon(notasDe: Record<string, { meta?: object; cuerpo?: string; md?: string; sinPortada?: boolean; archivos?: string[] }>): string {
  const raiz = mkdtempSync(path.join(tmpdir(), 'blog-'));
  temporales.push(raiz);
  for (const [slug, n] of Object.entries(notasDe)) {
    const dir = path.join(raiz, slug);
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'nota.json'), JSON.stringify({ ...base, slug, ...n.meta }));
    writeFileSync(path.join(dir, 'cuerpo.html'), n.cuerpo ?? '<p>Hello.</p>');
    writeFileSync(path.join(dir, 'nota.md'), n.md ?? '---\ntitle: x\n---\n\nHello.\n');
    if (!n.sinPortada) writeFileSync(path.join(dir, 'hero.jpg'), 'x');
    for (const f of n.archivos ?? []) writeFileSync(path.join(dir, f), 'x');
  }
  return raiz;
}
afterAll(() => temporales.forEach((t) => rmSync(t, { recursive: true, force: true })));

describe('validarMeta', () => {
  it('acepta una nota completa y calcula los minutos de lectura', () => {
    const m = validarMeta(base, 'una-nota');
    expect(m.minutos).toBe(5);
    expect(m.actualizada).toBeNull();
    expect(m.portada.credito).toBe('Cleveland Museum of Art, CC0');
  });

  it('«actualizada» igual a la fecha no cuenta como actualización; anterior, es error', () => {
    expect(validarMeta({ ...base, actualizada: '2026-11-20' }, 'una-nota').actualizada).toBeNull();
    expect(validarMeta({ ...base, actualizada: '2026-12-01' }, 'una-nota').actualizada).toBe('2026-12-01');
    expect(() => validarMeta({ ...base, actualizada: '2026-11-01' }, 'una-nota')).toThrow(NotaInvalida);
  });

  it.each([
    ['slug distinto a la carpeta', { slug: 'otra' }],
    ['sin título', { titulo: ' ' }],
    ['fecha mal escrita', { fecha: '20-11-2026' }],
    ['fecha que no existe', { fecha: '2026-13-45' }],
    ['día 30 de febrero', { fecha: '2026-02-30' }],
    ['actualizada que no existe', { actualizada: '2026-11-31' }],
    ['portada chica', { portada: { ...base.portada, ancho: 800 } }],
    ['portada con carpeta', { portada: { ...base.portada, archivo: '../hero.jpg' } }],
    ['portada en un formato que la revisión no cubre', { portada: { ...base.portada, archivo: 'hero.gif' } }],
    ['portada sin texto alternativo', { portada: { ...base.portada, alt: '' } }],
    // Campos de una sola línea (revisión limpia del 22-nov): un salto metería una línea nueva en /blog/llms.txt o en el
    // feed, y un carácter de control deja el Atom inválido. U+2028 y U+2029 también cortan la línea en muchos lectores.
    ['título con salto de línea', { titulo: 'A note\n- [Injected](https://evil.example/)' }],
    ['descripción con U+2028', { descripcion: `What agents do${String.fromCharCode(0x2028)}when they open a page.` }],
    ['descripción con U+2029', { descripcion: `What agents do${String.fromCharCode(0x2029)}when they open a page.` }],
    ['autor con un carácter de control', { autor: `Agent${String.fromCharCode(0)}Field Trip` }],
    ['texto alternativo con tabulador', { portada: { ...base.portada, alt: 'A painting\tof a road' } }],
    ['etiqueta con salto de línea', { etiquetas: ['agents', 'llms\ntxt'] }],
    ['crédito con un carácter de control', { portada: { ...base.portada, credito: `Cleveland Museum of Art${String.fromCharCode(7)}` } }],
  ])('rechaza: %s', (_caso, cambio) => {
    expect(() => validarMeta({ ...base, ...cambio }, 'una-nota')).toThrow(NotaInvalida);
  });

  it('los espacios y saltos de las orillas se siguen recortando sin error', () => {
    expect(validarMeta({ ...base, titulo: '  A note about agents\n' }, 'una-nota').titulo).toBe('A note about agents');
  });

  it('rechaza una carpeta con mayúsculas o espacios', () => {
    expect(() => validarMeta({ ...base, slug: 'Una Nota' }, 'Una Nota')).toThrow(NotaInvalida);
  });
});

/** Un cuerpo como los que escribe el taller: todo lo que sí se permite, en su forma exacta. */
const CUERPO_NORMAL =
  '<blockquote>\n<p><strong>Key takeaways</strong></p>\n<ul>\n<li>One <a href="https://example.org/x?a=1&amp;b=2">source</a>.</li>\n</ul>\n</blockquote>\n' +
  '<h2 id="who-is-knocking">Who is knocking</h2>\n<p>Text with <code>llms.txt</code>, <em>emphasis</em>, 5 &lt; 6 and an <a href="#sources">anchor</a>, ' +
  '<a href="/about">a page</a> and <a href="mailto:hello@agentfieldtrip.com">mail</a>.<sup id="fnref:1"><a class="footnote-ref" href="#fn:1">1</a></sup></p>\n' +
  '<div class="table-wrap" role="region" aria-label="Table" tabindex="0"><table>\n<thead>\n<tr>\n<th>Crawler</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>GPTBot</td>\n</tr>\n</tbody>\n</table></div>\n' +
  '<figure class="blog-chart">\n<svg aria-label="Each agent&#x27;s share: A 10%, B 90%." viewbox="0 0 560 380" role="img">\n' +
  '<text x="280.0" y="29" text-anchor="middle" font-size="18" fill="currentColor"><tspan x="136.0" dy="12">Title</tspan></text>\n' +
  '<line x1="145" y1="78.0" x2="510" y2="78.0" stroke="currentColor" stroke-width="1"></line>\n' +
  '<rect x="145" y="78.0" width="365.0" height="37.6" rx="4" fill="#f97316"></rect><circle cx="10" cy="10" r="7" fill="#38bdf8"></circle>\n' +
  '<text x="1" y="2" font-size="12" fill="var(--chart-muted, currentColor)">%</text>\n</svg>\n<figcaption>Source: <a href="https://example.org/">Example</a>.</figcaption>\n</figure>\n' +
  '<pre><code>curl -s -H "Accept: text/markdown" https://example.com/\n</code></pre>\n<hr>\n<img src="chart-1.png" alt="A chart" width="800" height="400">';

describe('prepararCuerpo', () => {
  it('acepta un cuerpo como los del taller y devuelve sus imágenes', () => {
    expect(revisarCuerpo(CUERPO_NORMAL, 'una-nota')).toEqual(['chart-1.png']);
  });

  it('apunta las imágenes a la carpeta pública de la nota y las vuelve perezosas', () => {
    const html = prepararCuerpo('<p>Hi</p><img src="chart-1.png" alt="A chart"><img src="./foto.webp" alt="">', 'una-nota');
    expect(html).toContain('<img loading="lazy" decoding="async" src="/blog/una-nota/chart-1.png"');
    expect(html).toContain('src="/blog/una-nota/foto.webp"');
  });

  it('código y gráficas quedan enfocables con el teclado (se desplazan de lado); lo demás no cambia', () => {
    const listo = prepararCuerpo(CUERPO_NORMAL, 'una-nota');
    expect(listo).toContain('<pre tabindex="0"><code>');
    expect(listo).toContain('<figure class="blog-chart" tabindex="0">');
    expect(listo.replace(' tabindex="0"><code>', '><code>').replace('blog-chart" tabindex="0"', 'blog-chart"').replace('<img loading="lazy" decoding="async" src="/blog/una-nota/', '<img src="')).toBe(CUERPO_NORMAL);
  });

  it.each([
    // Contenido activo
    ['script', '<p>x</p><script>alert(1)</script>'],
    ['script con espacios', '<p>x</p>< script src="x">'],
    ['iframe', '<iframe src="https://x.test"></iframe>'],
    ['manejador', '<p onclick="x()">x</p>'],
    ['manejador pegado a una diagonal', '<svg/onload=alert(1)>'],
    ['manejador pegado a una diagonal en details', '<details/open/ontoggle=alert(1)>'],
    ['manejador pegado a una comilla', '<img src="a.png"onerror="alert(1)">'],
    ['manejador en svg', '<svg onload="x()"></svg>'],
    ['manejador con mayúsculas', '<p ONCLICK="x()">x</p>'],
    ['etiqueta en mayúsculas', '<SCRIPT>alert(1)</SCRIPT>'],
    ['etiqueta partida en dos líneas', '<img\nsrc="a.png" alt="">'],
    ['estilo', '<style>p{color:red}</style>'],
    ['formulario', '<form action="/x"><input name="a"></form>'],
    ['math', '<math><mi>x</mi></math>'],
    ['comentario', '<!-- hola --><p>x</p>'],
    ['comentario condicional', '<!--[if IE]><p>x</p><![endif]-->'],
    ['otro h1', '<h1>Otro título</h1>'],
    ['título interno de svg', '<svg><title>x</title></svg>'],
    // Enlaces con esquemas que ejecutan
    ['javascript:', '<a href="javascript:alert(1)">x</a>'],
    ['javascript: con entidad numérica', '<a href="&#106;avascript:alert(1)">x</a>'],
    ['javascript: con entidad con nombre', '<a href="javascript&colon;alert(1)">x</a>'],
    ['javascript: con tabulador', '<a href="java\tscript:alert(1)">x</a>'],
    ['javascript: con carácter de control', '<a href="\u0001javascript:alert(1)">x</a>'],
    ['data: en enlace', '<a href="data:text/html,x">x</a>'],
    ['enlace sin protocolo', '<a href="//otro.test/x">x</a>'],
    ['enlace en svg', '<svg><a xlink:href="https://x.test">x</a></svg>'],
    ['animación que cambia el enlace', '<svg><a><animate attributeName="href" values="javascript:alert(1)"></animate></a></svg>'],
    ['set en svg', '<svg><set attributeName="href" to="javascript:alert(1)"></set></svg>'],
    ['ping', '<a href="https://example.org/" ping="https://x.test/p">x</a>'],
    // Recursos de fuera
    ['data: en imagen', '<img src="data:image/png;base64,AAAA" alt="">'],
    ['imagen de otro sitio', '<img src="https://otro.test/a.png" alt="">'],
    ['imagen con diagonales invertidas', '<img src="https:\\\\otro.test/a.png" alt="">'],
    ['imagen con entidad', '<img src="&#104;ttps://otro.test/a.png" alt="">'],
    ['imagen sin protocolo', '<img src="//otro.test/a.png" alt="">'],
    ['imagen con espacio antes de la URL', '<img src=" https://otro.test/a.png" alt="">'],
    ['imagen con comillas simples', "<img src='a.png' alt=''>"],
    ['imagen sin comillas', '<img src=a.png alt=x>'],
    ['imagen que sale de la carpeta', '<img src="../../secreto.png" alt="">'],
    ['imagen en formato no cubierto', '<img src="a.gif" alt="">'],
    ['srcset', '<img src="a.png" srcset="https://otro.test/a.png 2x" alt="">'],
    ['estilo en línea', '<p style="background:url(https://x.test/a.png)">x</p>'],
    ['estilo en línea sin comillas', '<p style=background:url(https://x.test/a.png)>x</p>'],
    ['relleno que carga un recurso', '<svg><rect fill="url(https://x.test/a.svg#b)"></rect></svg>'],
    ['svg con archivo externo', '<svg><use href="https://x.test/a.svg#b"></use></svg>'],
    ['svg con imagen', '<svg><image href="a.png"></image></svg>'],
    ['filtro que carga una imagen', '<svg><feImage href="https://x.test/a.png"></feImage></svg>'],
    // Clases, ids y roles que romperían la página
    ['clase del sitio que tapa la página', '<a class="fixed inset-0" href="https://example.org/">x</a>'],
    ['clase que esconde texto', '<p class="hidden">x</p>'],
    ['clase solo para lectores de pantalla', '<p class="sr-only">x</p>'],
    ['dos clases', '<div class="table-wrap footnote">x</div>'],
    ['rol que interrumpe', '<p role="alert">x</p>'],
    ['id que tapa una variable del sitio', '<p id="__next_f">x</p>'],
    ['id en mayúsculas', '<span id="TURBOPACK">x</span>'],
    ['id del salto al contenido', '<p id="contenido">x</p>'],
    // Etiquetas mal cerradas
    ['cierres de más', '<p>x</p></div></div>'],
    ['enlace sin cerrar', '<p><a href="https://example.org/">x</p>'],
    ['svg sin cerrar', '<figure class="blog-chart"><svg viewbox="0 0 1 1" role="img"></figure>'],
    ['párrafo sin cerrar al final', '<p>x'],
    ['cierres cruzados', '<p><em>x</p></em>'],
    ['cierre de una etiqueta que no lleva', '<p>x</p></br>'],
    // Forma que el taller no escribe
    ['etiqueta que se cierra sola', '<br/>'],
    ['un menor suelto', '<p>5 < 6</p>'],
    ['etiqueta sin cerrar al final', '<p>x</p><a href="https://example.org/"'],
  ])('detiene el build con: %s', (_caso, html) => {
    expect(() => prepararCuerpo(html, 'una-nota')).toThrow(NotaInvalida);
  });
});

describe('notas', () => {
  it('sin carpeta de blog devuelve una lista vacía', () => {
    expect(notas(path.join(tmpdir(), 'no-existe-este-blog'))).toEqual([]);
  });

  it('ordena de la más nueva a la más vieja', () => {
    const raiz = blogCon({ vieja: { meta: { fecha: '2026-10-01' } }, nueva: { meta: { fecha: '2026-11-21' } }, media: { meta: { fecha: '2026-11-02' } } });
    expect(notas(raiz).map((n) => n.slug)).toEqual(['nueva', 'media', 'vieja']);
  });

  it('falla con el nombre de la nota si falta una imagen o el cuerpo trae algo activo', () => {
    expect(() => notas(blogCon({ rota: { sinPortada: true } }))).toThrow(/blog\/rota: no está la imagen hero\.jpg/);
    expect(() => notas(blogCon({ 'sin-grafica': { cuerpo: '<img src="chart-9.png" alt="x">' } }))).toThrow(/blog\/sin-grafica: no está la imagen chart-9\.png/);
    expect(() => notas(blogCon({ mala: { cuerpo: '<script>x</script>' } }))).toThrow(/blog\/mala: cuerpo\.html trae/);
  });

  it('junta la portada y las imágenes del cuerpo, sin repetir', () => {
    const raiz = blogCon({ 'con-imagen': { cuerpo: '<img src="chart-1.png" alt="x"><img src="hero.jpg" alt="y">', archivos: ['chart-1.png'] } });
    expect(notas(raiz)[0].imagenes).toEqual(['hero.jpg', 'chart-1.png']);
  });

  // Revisión limpia del 22-nov: el gemelo .md se publicaba sin revisar. Mismo criterio que el cuerpo para los esquemas
  // que ejecutan algo o leen archivos; lo que está en un bloque o fragmento de código es un ejemplo y no cuenta.
  it.each([
    ['enlace', '[Click](javascript:alert(1))'],
    ['enlace con espacios y ángulos', '[Click]( <JavaScript:alert(1)>)'],
    ['enlace con tabulador en medio del esquema', '[Click](<java\tscript:alert(1)>)'],
    ['imagen con data:', '![x](data:image/svg+xml;base64,PHN2Zz4=)'],
    ['referencia', '[a]: vbscript:msgbox(1)'],
    ['enlace automático', '<file:///etc/passwd>'],
    ['HTML suelto', '<a href="javascript:alert(1)">x</a>'],
  ])('nota.md con un esquema peligroso detiene el build: %s', (_caso, linea) => {
    expect(() => notas(blogCon({ 'md-malo': { md: `---\ntitle: x\n---\n\nHello.\n\n${linea}\n` } }))).toThrow(/blog\/md-malo: nota\.md trae/);
  });

  it('nota.md: los ejemplos en código, las notas al pie y los enlaces normales pasan', () => {
    const md = [
      '---', 'title: x', '---', '',
      'Use `javascript:void(0)` only in examples.[^1]', '',
      '```html', '<a href="javascript:void(0)">x</a>', '<img src="data:image/png;base64,AAAA">', '```', '',
      '[Source](https://example.org/data:2025) · [mail](mailto:hello@agentfieldtrip.com) · [page](/about) · [up](#top)', '',
      '[^1]: Data: Cloudflare Radar, 2025.',
    ].join('\n');
    expect(notas(blogCon({ 'md-bueno': { md } }))[0].markdown).toBe(md);
  });

  // Un enlace simbólico (o un junction de Windows, que no pide permisos de administrador) en la carpeta de la nota haría
  // que el build copiara a public/ un archivo de fuera del proyecto. Las pruebas usan junctions a carpetas temporales.
  function carpetaTemporal(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'blog-fuera-'));
    temporales.push(dir);
    writeFileSync(path.join(dir, 'secreto.txt'), 'x');
    return dir;
  }

  it('una imagen que no es un archivo de verdad (un enlace) detiene el build', () => {
    const raiz = blogCon({ enlazada: { sinPortada: true } });
    symlinkSync(carpetaTemporal(), path.join(raiz, 'enlazada', 'hero.jpg'), 'junction');
    expect(() => notas(raiz)).toThrow(/blog\/enlazada: no está la imagen hero\.jpg/);
  });

  it('una carpeta de nota que es un enlace detiene el build en vez de leer lo que hay del otro lado', () => {
    const fuera = blogCon({ 'nota-de-fuera': {} });
    const raiz = blogCon({ normal: {} });
    symlinkSync(path.join(fuera, 'nota-de-fuera'), path.join(raiz, 'nota-de-fuera'), 'junction');
    expect(() => notas(raiz)).toThrow(/blog\/nota-de-fuera: la carpeta es un enlace/);
  });
});

describe('lo que se publica para agentes', () => {
  const md = [
    '---', 'title: "A note"', 'date: 2026-11-20', '---', '',
    '# A note about agents', '', 'First line.', '',
    '**In this note:**', '', '- [Who is knocking](#who-is-knocking)', '- [Sources](#sources)', '',
    '## Who is knocking {#who-is-knocking}', '', '![A chart](chart-1.png)', '', '![Abs](https://example.org/a.png)', '',
    '<figure class="blog-chart">', '<svg aria-label="Who asked. Each agent&#x27;s share: A 10%, B 90%." viewBox="0 0 560 380" role="img">', '<rect x="1" y="2"></rect>', '</svg>',
    '<figcaption>Source: <a href="https://example.org/">Example</a>.</figcaption>', '</figure>', '',
    '```bash', '# not a heading {#keep}', 'echo "![not an image](x.png)"', '```', '',
    '## Sources {#sources}', '', '- [Example](https://example.org/)', '',
  ].join('\n');
  const raiz = blogCon({ 'una-nota': { md } });
  const lista = notas(raiz);
  const gemelo = gemeloMd(lista[0]);

  it('el gemelo Markdown lleva sus datos, un solo título e imágenes con URL completa', () => {
    expect(gemelo).toContain('url: https://agentfieldtrip.com/blog/una-nota');
    expect(gemelo.match(/^# /gm)).toHaveLength(2); // el título y la línea del bloque de código, que no se toca
    expect(gemelo).not.toContain('date: 2026-11-20');
    expect(gemelo).toContain('![A chart](https://agentfieldtrip.com/blog/una-nota/chart-1.png)');
    expect(gemelo).toContain('![Abs](https://example.org/a.png)');
    expect(gemelo).toContain('Cover image: Cleveland Museum of Art, CC0');
  });

  it('sin anclas de HTML, con el índice como lista y la gráfica como texto con sus datos', () => {
    expect(gemelo).toContain('\n## Who is knocking\n');
    expect(gemelo).toContain('\n## Sources\n');
    expect(gemelo).toContain('- Who is knocking\n- Sources\n');
    expect(gemelo).toContain("Chart: Who asked. Each agent's share: A 10%, B 90%.");
    expect(gemelo).not.toContain('<svg');
  });

  it('los bloques de código se copian sin tocar', () => {
    expect(gemelo).toContain('# not a heading {#keep}\necho "![not an image](x.png)"');
  });

  it('conserva las líneas en blanco: el índice no se pega al encabezado ni el encabezado al bloque de código', () => {
    expect(gemelo).toContain('- Who is knocking\n- Sources\n\n## Who is knocking\n\n![A chart]');
    const conCodigo = blogCon({ 'con-codigo': { md: '---\ntitle: x\n---\n\n## Check {#check}\n\n```bash\ncurl -s https://example.com/\n```\n\n- A step:\n\n  ```bash\n  echo "![y](b.png)" {#no}\n  ```\n' } });
    const md = gemeloMd(notas(conCodigo)[0]);
    expect(md).toContain('## Check\n\n```bash\ncurl -s https://example.com/\n```');
    expect(md).toContain('  ```bash\n  echo "![y](b.png)" {#no}\n  ```');
  });

  it('llms.txt enlaza el .md de cada nota y dice cuando no hay ninguna', () => {
    expect(llmsBlog(lista)).toContain('- [A note about agents](https://agentfieldtrip.com/blog/una-nota.md): What agents do when they open a page. (2026-11-20)');
    expect(llmsBlog([])).toContain('- No posts yet.');
  });

  // Revisión limpia del 22-nov: un «]» en el título cerraba el texto del enlace antes de tiempo, y un «[x](url)» en la
  // descripción metía en llms.txt un enlace que nadie revisó. Se escapan los corchetes (y la diagonal invertida).
  it('llms.txt y el gemelo escapan los corchetes del título, la descripción y el crédito', () => {
    const rara = { ...lista[0], titulo: 'Agents ] and [brackets', descripcion: 'See [this](https://evil.example/) now.' };
    expect(llmsBlog([rara])).toContain(
      '- [Agents \\] and \\[brackets](https://agentfieldtrip.com/blog/una-nota.md): See \\[this\\](https://evil.example/) now. (2026-11-20)',
    );
    const md = gemeloMd({ ...rara, portada: { ...rara.portada, credito: 'Photo [1](https://evil.example/)' } });
    expect(md).toContain('\n# Agents \\] and \\[brackets\n');
    expect(md).toContain('Cover image: Photo \\[1\\](https://evil.example/)');
    expect(md).toContain('title: "Agents ] and [brackets"'); // en el encabezado YAML va como texto JSON, sin escapar
  });

  it('el feed es Atom válido en lo básico, escapa el texto y usa la fecha de actualización', () => {
    const feed = feedAtom([{ ...lista[0], titulo: 'Agents & <tags>', actualizada: '2026-11-25' }]);
    expect(feed).toContain('<title>Agents &amp; &lt;tags&gt;</title>');
    expect(feed).toContain('<id>https://agentfieldtrip.com/blog/una-nota</id>');
    expect(feed).toContain('<published>2026-11-20T12:00:00Z</published>');
    expect(feed.match(/<updated>2026-11-25T12:00:00Z<\/updated>/g)).toHaveLength(2); // el del feed y el de la entrada
    expect(feed.trim().endsWith('</feed>')).toBe(true);
  });
});

describe('la nota real que ya está en contenido/blog', () => {
  it('pasa la lista blanca tal como llegó del taller', () => {
    const reales = notas();
    for (const n of reales) expect(n.cuerpo.length).toBeGreaterThan(500);
  });
});
