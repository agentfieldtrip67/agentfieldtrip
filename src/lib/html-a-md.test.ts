import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodificarEntidades, htmlAMarkdown, tituloDePagina } from './html-a-md';

// HTML que imita lo que exporta Next: clases, comentarios <!-- -->, spans bilingües, entidades.
const pagina = (main: string, titulo = 'Demo page · Agent Field Trip') =>
  `<!DOCTYPE html><html><head><title>${titulo}</title><script>var x = "<h1>no</h1>";</script></head><body><a href="#contenido">Skip</a><header><nav><a href="/">Home</a></nav></header>${main}<footer>pie</footer><script>1</script></body></html>`;

const md = (main: string, ruta = '/demo', titulo?: string) => htmlAMarkdown(pagina(main, titulo), { ruta }) ?? '';

describe('decodificarEntidades', () => {
  it('nombradas, decimales y hexadecimales; lo desconocido queda igual', () => {
    expect(decodificarEntidades('a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39; &#x27;f&#x27; &mdash; &nbsp;g &foo; &#0;')).toBe('a & b <c> "d" \'e\' \'f\' —  g &foo; &#0;');
  });
});

describe('tituloDePagina', () => {
  it('quita el sufijo del sitio y decodifica', () => {
    expect(tituloDePagina('<title>Developers: API &amp; MCP · Agent Field Trip</title>')).toBe('Developers: API & MCP');
    expect(tituloDePagina('<title>Sin sufijo</title>')).toBe('Sin sufijo');
  });
});

describe('htmlAMarkdown', () => {
  it('lleva frontmatter, empieza con el h1 y solo toma el main', () => {
    const r = md('<main id="contenido"><div class="contenedor"><h1 class="text-[52px]">Hola <!-- -->mundo</h1><p class="lectura">Texto.</p></div></main>');
    expect(r.startsWith('---\ntitle: "Demo page"\ncanonical: "https://agentfieldtrip.com/demo"\n---\n\n# Hola mundo\n\nTexto.\n')).toBe(true);
    expect(r).not.toContain('Skip');
    expect(r).not.toContain('pie');
    expect(r).not.toContain('no</h1>');
  });

  it('un párrafo dentro de un elemento de lista no queda pegado al enlace de antes', () => {
    const r = md('<main><h1>X</h1><ul><li><a href="/rooms/a">Room A</a><p class="t-suave">12 pieces · opens November 9</p></li></ul></main>');
    expect(r).toContain('- [Room A](https://agentfieldtrip.com/rooms/a) 12 pieces · opens November 9');
  });

  it('sin h1 usa el <title> sin sufijo', () => {
    const r = md('<main><p>Solo un párrafo.</p></main>');
    expect(r).toContain('\n---\n\n# Demo page\n\nSolo un párrafo.\n');
  });

  it('sube el h1 si lo antecede una etiqueta', () => {
    const r = md('<main><p class="t-etiqueta"><a href="/legal">Legal</a></p><h1>Privacy</h1><p>Texto.</p></main>');
    expect(r).toContain('# Privacy\n\n[Legal](https://agentfieldtrip.com/legal)\n\nTexto.');
  });

  it('deja solo el inglés de los pares bilingües y conserva un español sin gemelo', () => {
    const r = md(
      '<main><h1><span lang="en" class="bi ">Developers</span><span lang="es" class="bi ">Desarrolladores</span></h1>' +
        '<p lang="en" class="bi">English text.</p><p lang="es" class="bi">Texto en español.</p><p lang="es">Solo español.</p></main>',
    );
    expect(r).toContain('# Developers\n');
    expect(r).toContain('English text.');
    expect(r).not.toContain('Desarrolladores');
    expect(r).not.toContain('Texto en español');
    expect(r).toContain('Solo español.');
  });

  it('enlaces: relativos a absolutos, anclas a texto, mailto y externos intactos', () => {
    const r = md('<main><h1>T</h1><p><a href="/rooms">Rooms</a> <a href="/legal/privacy#x">P</a> <a href="#sec">ancla</a> <a href="mailto:hello@agentfieldtrip.com">mail</a> <a href="https://youtu.be/abc">yt</a> <a href="javascript:alert(1)">mal</a> <a href="rel.html">r</a></p></main>', '/legal/ai');
    expect(r).toContain('[Rooms](https://agentfieldtrip.com/rooms)');
    expect(r).toContain('[P](https://agentfieldtrip.com/legal/privacy#x)');
    expect(r).toContain(' ancla ');
    expect(r).not.toContain('(#sec)');
    expect(r).toContain('[mail](mailto:hello@agentfieldtrip.com)');
    expect(r).toContain('[yt](https://youtu.be/abc)');
    expect(r).toContain(' mal ');
    expect(r).not.toContain('javascript');
    expect(r).toContain('[r](https://agentfieldtrip.com/legal/rel.html)');
  });

  it('strong, em, code en línea y entidades', () => {
    const r = md('<main><h1>T</h1><p>Un <strong>fuerte</strong>, <em>énfasis</em> y <code>GET /api/v1/now</code> &amp; &lt;tag&gt; Tom&#x27;s.</p></main>');
    expect(r).toContain("Un **fuerte**, *énfasis* y `GET /api/v1/now` & <tag> Tom's.");
  });

  it('pre/code en bloque con valla y sin botones de copiar', () => {
    const r = md('<main><h1>T</h1><div class="boleto"><div class="relative"><pre aria-label="Copy" style="x"><code>curl https://agentfieldtrip.com/api/v1/now\n  --json &quot;{}&quot;</code></pre><button type="button" class="chip">Copy</button></div></div></main>');
    expect(r).toContain('```\ncurl https://agentfieldtrip.com/api/v1/now\n  --json "{}"\n```');
    expect(r).not.toContain('Copy');
  });

  it('listas anidadas y ordenadas', () => {
    const r = md('<main><h1>T</h1><ul><li>uno<ul><li>uno-a</li><li>uno-b<ol><li>x</li><li>y</li></ol></li></ul></li><li><a href="/a">dos</a></li></ul></main>');
    expect(r).toContain('- uno\n  - uno-a\n  - uno-b\n    1. x\n    2. y\n- [dos](https://agentfieldtrip.com/a)\n');
  });

  it('tablas simples, con th y con celdas con código y barras', () => {
    const r = md('<main><h1>T</h1><table class="w-full"><thead><tr><th>Status</th><th><span lang="en">Meaning</span><span lang="es">Qué significa</span></th></tr></thead><tbody><tr><td><code>200 / 201</code></td><td><span lang="en">Done a|b</span><span lang="es">Listo</span></td></tr><tr><td>404</td><td>No such page</td></tr></tbody></table></main>');
    expect(r).toContain('| Status | Meaning |\n| --- | --- |\n| `200 / 201` | Done a\\|b |\n| 404 | No such page |\n');
  });

  it('time, imágenes con alt (sin alt se omiten) y figcaption', () => {
    const r = md('<main><h1>T</h1><p>Vigente <time dateTime="2026-11-08"><span lang="en">November 8, 2026</span><span lang="es">8 de noviembre de 2026</span></time></p><figure><a href="https://youtu.be/1"><img src="/video/f.webp" srcSet="/a.webp 1x" alt="El museo" class="x"/></a><img src="/deco.png" alt=""/><figcaption>Pie de foto</figcaption></figure></main>');
    expect(r).toContain('Vigente November 8, 2026');
    expect(r).not.toContain('noviembre');
    expect(r).toContain('[![El museo](https://agentfieldtrip.com/video/f.webp)](https://youtu.be/1)');
    expect(r).not.toContain('deco.png');
    expect(r).toContain('Pie de foto');
  });

  it('quita svg, formularios, hidden, aria-hidden y el índice de anclas', () => {
    const r = md(
      '<main><h1>T</h1><nav aria-label="On this page"><ul><li><a href="#a">A</a></li></ul></nav><nav><a href="/developers/nvidia">NVIDIA</a></nav>' +
        '<svg><text>logo</text></svg><form><label>Nombre</label><input name="n"/></form><p hidden>oculto</p><span aria-hidden="true">▶︎</span><h2>Real</h2></main>',
    );
    expect(r).not.toMatch(/On this page|logo|Nombre|oculto|▶/);
    expect(r).toContain('[NVIDIA](https://agentfieldtrip.com/developers/nvidia)');
    expect(r).toContain('## Real');
  });

  it('en un índice mezclado quita las entradas de ancla y deja los enlaces a otras páginas', () => {
    const r = md('<main><h1>T</h1><nav><ul><li><a href="#q">Quickstart</a></li><li><a href="/developers/nvidia">NVIDIA</a></li></ul></nav></main>');
    expect(r).not.toContain('Quickstart');
    expect(r).toContain('- [NVIDIA](https://agentfieldtrip.com/developers/nvidia)');
  });

  it('h5/h6 bajan a ####', () => {
    expect(md('<main><h1>T</h1><h5>Menor</h5></main>')).toContain('#### Menor');
  });

  it('sin main devuelve null', () => {
    expect(htmlAMarkdown('<html><body><p>x</p></body></html>', { ruta: '/x' })).toBeNull();
  });
});

// HTML real del último `next build` (out/ no se versiona: sin él la prueba se salta).
describe.skipIf(!existsSync('out/developers.html'))('con el HTML real exportado', () => {
  const real = (ruta: string) => htmlAMarkdown(readFileSync(`out${ruta}.html`, 'utf8'), { ruta }) ?? '';

  it('/developers: título, bloques de código, tablas y nada en español ni de interfaz', () => {
    const r = real('/developers');
    expect(r.startsWith('---\ntitle: "Developers: API docs and MCP server"\ncanonical: "https://agentfieldtrip.com/developers"\n---\n\n# Developers\n')).toBe(true);
    // Desde el 10-nov la valla dice su lenguaje (AgentReady AR-READ-05; Copiar pone class="language-…").
    expect(r).toContain('```bash\ncurl https://agentfieldtrip.com/api/v1/now\n```');
    expect(r).toContain('| Status | Meaning |\n| --- | --- |\n');
    expect(r).not.toMatch(/Desarrolladores|<span|class=|\(#/);
  });

  it('/legal/ai: enlaces absolutos y la fecha en inglés', () => {
    const r = real('/legal/ai');
    expect(r).toContain('[Legal](https://agentfieldtrip.com/legal)');
    expect(r).toContain('In force since November 8, 2026');
    expect(r).not.toContain('noviembre');
  });
});
