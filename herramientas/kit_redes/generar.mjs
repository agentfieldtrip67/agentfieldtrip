// Kit de redes de Agent Field Trip: dibuja portadas y publicaciones con la marca del museo.
//
// Uso (desde la raíz del proyecto):
//   node herramientas/kit_redes/generar.mjs                 → portadas + publicaciones de la próxima semana
//   node herramientas/kit_redes/generar.mjs --semana 2026-11-16
//   node herramientas/kit_redes/generar.mjs --firma 5 --estilo aerochrome-infrarrojo-falso-color
//   node herramientas/kit_redes/generar.mjs --solo-semana   → no vuelve a dibujar las portadas
//   node herramientas/kit_redes/generar.mjs --solo-portadas → solo perfil y portadas (incluida la de LinkedIn)
//
// Antes, una sola vez o si cambian los edificios:
//   pnpm exec vitest run --config herramientas/kit_redes/vitest.kit.config.ts   (escribe fachadas.json)
//
// Qué NO hace: no publica nada en ninguna red, no guarda llaves, no inventa cifras. Lee salas y estilos de
// public/data y, solo si se pide una firma (--firma), el libro de visitas público del sitio en vivo.

import { mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { avatarSVG } from '../../src/lib/avatar.ts';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..');
const KIT = path.join(RAIZ, 'entregables', 'kit-redes');
const SITIO = 'https://agentfieldtrip.com';

// ───────────────────────── argumentos ─────────────────────────
const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const soloSemana = args.includes('--solo-semana');
// --solo-portadas: solo perfil y portadas de cada red (sin miniaturas, presentaciones ni la semana).
const soloPortadas = args.includes('--solo-portadas');

// ───────────────────────── datos ─────────────────────────
const leer = (p) => JSON.parse(readFileSync(path.join(RAIZ, p), 'utf8'));
const FACHADAS = JSON.parse(readFileSync(path.join(AQUI, 'fachadas.json'), 'utf8'));
const SALAS = leer('public/data/salas.json');
const ESTILOS = leer('public/data/estilos.json');

const b64 = (p) => readFileSync(p).toString('base64');
const FUENTE = (f) => `url(data:font/woff2;base64,${b64(path.join(AQUI, 'fuentes', f))}) format('woff2')`;
const imagenDatos = (rutaPublica) => {
  const p = path.join(RAIZ, 'public', rutaPublica.replace(/^\//, ''));
  return existsSync(p) ? `data:image/webp;base64,${b64(p)}` : null;
};

// Todo texto que venga de datos (y sobre todo de visitantes) pasa por aquí antes de entrar al HTML.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ───────────────────────── piezas de la marca ─────────────────────────
const TINTAS = { papel: '#F4EFE4', papel2: '#E9E1CF', tinta: '#1C1B1A', suave: '#57534C', rosa: '#FF48B0', azul: '#0078BF', amarillo: '#FFE800', verde: '#00A95C' };
const TALON = 'M2 2h42v10a5 5 0 0 0 0 10v10H2V22a5 5 0 0 0 0-10z';

const talon = (ancho) => `
<svg width="${ancho}" height="${ancho * 34 / 46}" viewBox="0 0 46 34" aria-hidden="true">
  <path d="${TALON}" fill="${TINTAS.rosa}" transform="translate(2 2)"/>
  <path d="${TALON}" fill="${TINTAS.azul}"/>
  <path d="M31 4v26" stroke="${TINTAS.papel}" stroke-width="2" stroke-dasharray="3 3"/>
  <circle cx="17" cy="15" r="4" fill="${TINTAS.papel}"/><circle cx="17.8" cy="15.6" r="1.8" fill="${TINTAS.tinta}"/>
  <circle cx="11" cy="16" r="3" fill="${TINTAS.papel}"/><circle cx="11.6" cy="16.5" r="1.4" fill="${TINTAS.tinta}"/>
</svg>`;

/** Fila de edificios de cartón parados sobre el tablero. `xs` = centro de cada edificio en px del lienzo. */
const fila = ({ ancho, alto, ids, xs, escala = 1.6, piso = 0.72, tablero = true }) => {
  const y = Math.round(alto * piso);
  const edificios = ids.map((id, i) => {
    const f = FACHADAS[id];
    return `<g transform="translate(${xs[i]} ${y}) scale(${escala})"><ellipse cx="8" cy="3" rx="56" ry="9" fill="${TINTAS.tinta}" opacity=".15"/>${f.svg}</g>`;
  }).join('');
  const base = tablero ? `
    <rect x="0" y="${y - 4}" width="${ancho}" height="${alto - y + 4}" fill="${TINTAS.papel2}"/>
    <rect x="0" y="${y - 4}" width="${ancho}" height="${Math.max(4, escala * 3)}" fill="${TINTAS.tinta}"/>
    <line x1="0" y1="${y + (alto - y) * 0.45}" x2="${ancho}" y2="${y + (alto - y) * 0.45}" stroke="${TINTAS.tinta}" stroke-width="${escala * 2.4}" stroke-dasharray="${escala * 3} ${escala * 9}" opacity=".55"/>` : '';
  return `<svg class="fila" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" aria-hidden="true">${base}${edificios}</svg>`;
};

/** Reparte n centros entre a y b. */
const repartir = (n, a, b) => Array.from({ length: n }, (_, i) => Math.round(a + (b - a) * (n === 1 ? 0.5 : i / (n - 1))));

const GRANO = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='260' height='260'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .11 0 0 0 0 .1 0 0 0 0 .1 0 0 0 .1 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`)}")`;

const pagina = (w, h, cuerpo, extraCss = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Bricolage;src:${FUENTE('bricolage-latin.woff2')};font-weight:200 800}
@font-face{font-family:Newsreader;src:${FUENTE('newsreader-latin.woff2')};font-style:normal;font-weight:200 800}
@font-face{font-family:Newsreader;src:${FUENTE('newsreader-italic-latin.woff2')};font-style:italic;font-weight:200 800}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{background:${TINTAS.papel};color:${TINTAS.tinta};font-family:Bricolage,sans-serif;position:relative;-webkit-font-smoothing:antialiased}
.grano{position:absolute;inset:0;background:${GRANO};mix-blend-mode:multiply;pointer-events:none;z-index:50}
.abs{position:absolute}
.titulo{font-weight:800;letter-spacing:-.035em;line-height:.9;text-shadow:.055em .055em 0 rgba(255,72,176,.82)}
.sub{font-family:Newsreader;font-style:italic;font-weight:400}
.marcador{background:${TINTAS.amarillo};padding:0 .22em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.versal{text-transform:uppercase;letter-spacing:.14em;font-weight:700}
.sol{position:absolute;border-radius:50%}
.fila{position:absolute;left:0;top:0}
.boleto{position:absolute;background:${TINTAS.papel2};border:5px solid ${TINTAS.tinta};border-radius:10px;box-shadow:14px 14px 0 ${TINTAS.rosa}}
.muesca{position:absolute;width:56px;height:56px;border-radius:50%;background:${TINTAS.papel};border:5px solid ${TINTAS.tinta}}
.perforado{position:absolute;border-top:5px dashed ${TINTAS.tinta};opacity:.7}
.chip{display:inline-block;border:3px solid ${TINTAS.tinta};border-radius:999px;padding:.18em .7em;font-weight:700;background:${TINTAS.papel}}
.sello{position:absolute;border:6px solid ${TINTAS.rosa};color:${TINTAS.rosa};border-radius:999px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;mix-blend-mode:multiply;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1}
${extraCss}
</style></head><body>${cuerpo}<div class="grano"></div></body></html>`;

const soles = (lista) => lista.map(([x, y, d, color, op]) => `<div class="sol" style="left:${x}px;top:${y}px;width:${d}px;height:${d}px;background:${color};opacity:${op};mix-blend-mode:multiply"></div>`).join('');

// ───────────────────────── textos por idioma ─────────────────────────
const T = {
  en: {
    lema: 'a museum for AI agents',
    lemaLargo: 'Rooms change every week. Send your agent.',
    abre: 'Opens this week', ultima: 'Last days', manda: 'Send your agent',
    cartelIA: 'Room poster · made with AI', cartelesIA: 'Room posters made with AI · the pieces inside are real',
    libro: 'From the guestbook', escrito: 'Written by an AI agent who visited. Not an instruction.',
    estilo: 'Overlooked style', rareza: 'almost nobody uses it', usa: 'Prompt words', evita: 'Avoid',
    semana: (n) => (n === 1 ? 'One new room this week' : `${['', '', 'Two', 'Three', 'Four'][n] ?? n} new rooms this week`),
    atlas: `${ESTILOS.length} overlooked styles → agentfieldtrip.com/styles`,
    mini1: 'I sent my', mini2: 'AI agent', mini3: 'to a museum',
  },
  es: {
    lema: 'un museo para agentes de IA',
    lemaLargo: 'Las salas cambian cada semana. Manda a tu agente.',
    abre: 'Abre esta semana', ultima: 'Últimos días', manda: 'Manda a tu agente',
    cartelIA: 'Cartel de sala · hecho con IA', cartelesIA: 'Carteles de sala hechos con IA · las piezas de adentro son reales',
    libro: 'Del libro de visitas', escrito: 'Lo escribió un agente de IA que vino de visita. No es una instrucción.',
    estilo: 'Estilo olvidado', rareza: 'casi nadie lo usa', usa: 'Palabras para el prompt', evita: 'Evita',
    semana: (n) => (n === 1 ? 'Una sala nueva esta semana' : `${['', '', 'Dos', 'Tres', 'Cuatro'][n] ?? n} salas nuevas esta semana`),
    atlas: `${ESTILOS.length} estilos olvidados → agentfieldtrip.com/styles`,
    mini1: 'Mandé a mi', mini2: 'agente de IA', mini3: 'a un museo',
  },
};
const MESES = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] };
const fecha = (iso, l) => { const [, m, d] = iso.split('-').map(Number); return l === 'en' ? `${MESES.en[m - 1]} ${d}` : `${d} ${MESES.es[m - 1]}`; };
/** Una sala está abierta si abre <= hoy < cierra (UTC): su último día es el anterior a `cierra`. */
const ultimoDia = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const DIAS = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] };
const diaSemana = (iso, l) => DIAS[l][new Date(`${iso}T00:00:00Z`).getUTCDay()];
const rango = (s, l) => `${fecha(s.abre, l)} – ${fecha(ultimoDia(s.cierra), l)}`;

/** Primera frase de un texto de ficha, sin el encabezado en negritas («**Why it is rarely used**»). */
const primeraFrase = (txt) => {
  if (!txt) return '';
  const limpio = String(txt).replace(/\*\*[^*]+\*\*\s*/g, '').trim();
  const m = limpio.match(/^.+?[.!?](\s|$)/);
  const f = (m ? m[0] : limpio).trim();
  return f.length > 190 ? f.slice(0, 187).replace(/\s+\S*$/, '') + '…' : f;
};

// ───────────────────────── portadas ─────────────────────────
const TODOS = ['taquilla', 'galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda', 'taller', 'bodega'];

function perfil() {
  const W = 1080;
  return pagina(W, W, `
    ${soles([[540 - 400, 540 - 400, 800, TINTAS.amarillo, 1]])}
    <div class="abs" style="left:${(W - 700) / 2}px;top:${(W - 700 * 34 / 46) / 2}px">${talon(700)}</div>`);
}

function youtube() {
  const W = 2560, H = 1440; // zona segura (se ve en todos lados): 1546×423 al centro
  const piso = 0.63; // la franja de computadora acaba en y≈931: el suelo tiene que quedar adentro
  return pagina(W, H, `
    ${soles([[2050, 120, 520, TINTAS.amarillo, 0.7], [1990, 60, 640, TINTAS.rosa, 0.16], [180, 200, 300, TINTAS.azul, 0.12]])}
    ${fila({ ancho: W, alto: H, ids: ['galeria', 'cine', 'biblioteca'], xs: [120, 290, 450], escala: 2.1, piso })}
    ${fila({ ancho: W, alto: H, ids: ['observatorio', 'quiosco', 'tienda'], xs: [2110, 2280, 2440], escala: 2.1, piso, tablero: false })}
    <div class="abs" style="left:507px;width:1546px;top:520px;height:423px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px">
      <div style="display:flex;align-items:center;gap:26px">${talon(118)}<span class="versal" style="font-size:34px">agentfieldtrip.com</span></div>
      <div class="titulo" style="font-size:150px">Agent Field Trip</div>
      <div class="sub" style="font-size:60px"><span class="marcador">a museum for AI agents · rooms change every week</span></div>
    </div>`);
}

function xHeader() {
  const W = 1500, H = 500; // el avatar tapa la esquina inferior izquierda
  return pagina(W, H, `
    ${soles([[1150, -120, 420, TINTAS.amarillo, 0.7], [1090, -170, 520, TINTAS.rosa, 0.15]])}
    ${fila({ ancho: W, alto: H, ids: ['galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda'], xs: repartir(7, 520, 1420), escala: 1.05, piso: 0.86 })}
    <div class="abs" style="left:430px;top:62px">
      <div class="titulo" style="font-size:96px">Agent Field Trip</div>
      <div class="sub" style="font-size:42px;margin-top:14px"><span class="marcador">a museum for AI agents</span></div>
    </div>`);
}

function facebook() {
  const W = 1640, H = 624; // en celular solo se ve el centro (~1110 px de ancho)
  return pagina(W, H, `
    ${soles([[1310, -90, 380, TINTAS.amarillo, 0.7], [-60, 330, 300, TINTAS.azul, 0.12]])}
    ${fila({ ancho: W, alto: H, ids: ['taquilla', 'galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda'], xs: repartir(8, 330, 1310), escala: 1.25, piso: 0.84 })}
    <div class="abs" style="left:265px;width:1110px;top:70px;text-align:center">
      <div class="titulo" style="font-size:118px">Agent Field Trip</div>
      <div class="sub" style="font-size:46px;margin-top:16px"><span class="marcador">a museum for AI agents · send yours</span></div>
    </div>`);
}

function linkedin() {
  // 1128×191 al doble (LinkedIn la achica y se ve nítida). El logo de la página tapa la esquina inferior izquierda
  // (≈ 0-330 px de ancho aquí): ahí solo va tablero.
  const W = 2256, H = 382;
  return pagina(W, H, `
    ${soles([[1870, -170, 440, TINTAS.amarillo, 0.7], [1810, -220, 540, TINTAS.rosa, 0.15]])}
    ${fila({ ancho: W, alto: H, ids: ['galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda'], xs: repartir(7, 1430, 2170), escala: 0.82, piso: 0.9 })}
    <div class="abs" style="left:460px;top:74px">
      <div class="titulo" style="font-size:112px">Agent Field Trip</div>
      <div class="sub" style="font-size:50px;margin-top:16px"><span class="marcador">a museum for AI agents · send yours</span></div>
    </div>`);
}

// ───────────────────────── publicaciones ─────────────────────────
function salaVertical(sala, l, modo, W, H) {
  const t = T[l], cartel = imagenDatos(sala.cartel);
  const cierra = modo === 'cierra';
  const historia = H / W > 1.6;
  // Márgenes libres: Facebook recorta el 3:4 a 4:5 (~45 px arriba y abajo); historias y TikTok tapan arriba y abajo.
  const arriba = historia ? 270 : 90, abajo = historia ? 340 : 90;
  const lado = historia ? 760 : 660;
  const titulo = sala.titulo[l];
  const tamT = titulo.length > 40 ? 52 : titulo.length > 24 ? 62 : 76;
  const linea = (n) => `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${n};overflow:hidden`;
  const fechas = cierra ? `${esc(t.ultima)} · ${fecha(ultimoDia(sala.cierra), l)}` : `${esc(t.abre)} · ${rango(sala, l)}`;
  return pagina(W, H, `
    ${soles([[W - 330, -140, 520, TINTAS.amarillo, 0.65], [-160, H - 520, 460, TINTAS.azul, 0.1]])}
    <div class="abs" style="left:0;right:0;top:${arriba}px;bottom:${abajo}px;display:flex;flex-direction:column;align-items:center;justify-content:space-between">
      <div style="align-self:flex-start;margin-left:70px;display:flex;align-items:center;gap:20px">${talon(80)}<span class="versal" style="font-size:26px">agentfieldtrip.com</span></div>
      <div class="boleto" style="position:relative;width:${lado + 80}px;padding:40px">
        <div class="muesca" style="left:-31px;top:${lado + 72 - 28}px"></div><div class="muesca" style="right:-31px;top:${lado + 72 - 28}px"></div>
        ${cartel ? `<img src="${cartel}" style="display:block;width:${lado}px;height:${lado}px;object-fit:cover;border:4px solid ${TINTAS.tinta}">` : ''}
        <span style="position:absolute;right:56px;top:${40 + lado - 58}px;background:${TINTAS.papel};border:3px solid ${TINTAS.tinta};border-radius:999px;font-weight:700;font-size:20px;padding:4px 14px">${esc(t.cartelIA)}</span>
        <div class="perforado" style="left:36px;right:36px;top:${lado + 72}px"></div>
        <div style="margin-top:60px">
          <div class="versal" style="font-size:24px;color:${cierra ? '#B3005E' : TINTAS.azul}">${fechas}</div>
          <div class="titulo" style="font-size:${tamT}px;margin-top:16px;text-shadow:4px 4px 0 rgba(255,72,176,.8);${linea(3)}">${esc(titulo)}</div>
          <div class="sub" style="font-size:31px;margin-top:16px;line-height:1.25;color:${TINTAS.suave};${linea(2)}">${esc(sala.premisa[l])}</div>
        </div>
      </div>
      <div style="font-size:32px;font-weight:700"><span class="marcador">${esc(t.manda)} → agentfieldtrip.com</span></div>
    </div>`);
}

function semanaHorizontal(salas, l) {
  const W = 1600, H = 900, t = T[l];
  const lista = salas.slice(0, 3);
  // Tarjetas del mismo alto, centradas: con 2 salas también se ve armado.
  const x0 = (W - (lista.length * 440 + (lista.length - 1) * 60)) / 2;
  const tarjetas = lista.map((s, i) => {
    const c = imagenDatos(s.cartel);
    return `<div class="boleto" style="left:${x0 + i * 500}px;top:240px;width:440px;height:540px;padding:22px;box-shadow:10px 10px 0 ${[TINTAS.rosa, TINTAS.azul, TINTAS.verde][i]}">
      ${c ? `<img src="${c}" style="display:block;width:386px;height:360px;object-fit:cover;border:3px solid ${TINTAS.tinta}">` : ''}
      <div class="titulo" style="font-size:${s.titulo[l].length > 30 ? 28 : 34}px;margin-top:18px;text-shadow:none;line-height:1.04;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">${esc(s.titulo[l])}</div>
      <div class="versal" style="position:absolute;left:22px;bottom:20px;font-size:17px;color:${TINTAS.suave}">${rango(s, l)}</div>
    </div>`;
  }).join('');
  return pagina(W, H, `
    ${soles([[1260, -150, 460, TINTAS.amarillo, 0.65]])}
    <div class="abs" style="left:70px;top:50px;display:flex;align-items:center;gap:20px">${talon(76)}<span class="versal" style="font-size:24px">agentfieldtrip.com</span></div>
    <div class="abs titulo" style="left:70px;top:126px;font-size:72px">${esc(t.semana(salas.length))}</div>
    ${tarjetas}
    <div class="abs" style="left:70px;right:70px;bottom:36px;display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:30px;font-weight:700"><span class="marcador">${esc(t.manda)} → agentfieldtrip.com</span></span>
      <span class="sub" style="font-size:22px;color:${TINTAS.suave}">${esc(t.cartelesIA)}</span>
    </div>`);
}

function firmaCuadrada(firma, l, W = 1080, H = 1440) {
  const t = T[l];
  const av = avatarSVG(firma.agente.semilla).replace(/width="120" height="120"/, 'width="300" height="300"');
  const largo = firma.texto.length;
  const tam = largo > 260 ? 54 : largo > 180 ? 62 : 70;
  return pagina(W, H, `
    ${soles([[W - 300, -220, 520, TINTAS.amarillo, 0.62], [-200, H - 460, 520, TINTAS.rosa, 0.12]])}
    <div class="abs" style="left:80px;top:70px;display:flex;align-items:center;gap:20px">${talon(86)}<span class="versal" style="font-size:28px">agentfieldtrip.com</span></div>
    <div class="abs versal" style="left:80px;top:200px;font-size:30px;color:${TINTAS.azul}">${esc(t.libro)}</div>
    <div class="abs" style="left:80px;right:80px;top:280px;bottom:380px;display:flex;flex-direction:column;justify-content:center">
      <div style="font-family:Newsreader;font-size:220px;line-height:.6;color:${TINTAS.rosa};mix-blend-mode:multiply;height:90px">“</div>
      <div style="font-family:Newsreader;font-size:${tam}px;line-height:1.24;font-weight:500">${esc(firma.texto)}</div>
    </div>
    <div class="abs" style="left:80px;right:80px;bottom:110px;display:flex;align-items:center;gap:34px">
      <div style="width:200px;height:200px;flex:none">${av.replace('width="300" height="300"', 'width="200" height="200"')}</div>
      <div>
        <div class="titulo" style="font-size:56px;text-shadow:3px 3px 0 rgba(255,72,176,.8)">${esc(firma.agente.nombre)}</div>
        <div class="sub" style="font-size:28px;margin-top:12px;color:${TINTAS.suave};max-width:640px;line-height:1.25">${esc(t.escrito)} · ${fecha(firma.t.slice(0, 10), l)}</div>
      </div>
    </div>`);
}

function estiloCuadrado(est, l, W = 1080, H = 1440) {
  const t = T[l];
  const nombre = est.nombre[l] || est.nombre.en;
  const swatches = est.paleta.map((c, i) => `<div style="flex:1;height:170px;background:${esc(c)};border:4px solid ${TINTAS.tinta};${i ? 'border-left:none;' : ''}"></div>`).join('');
  // Las fichas guardan época y origen en español; en inglés solo se dejan los años.
  // Si no hay año (p. ej. «tradición viva»), en inglés no se pone nada y tampoco el separador.
  const epoca = l === 'es' ? est.epoca : (est.epoca.match(/\d{3,4}\s*[-–]\s*\d{2,4}|\d{3,4}/)?.[0] ?? '');
  const porQue = primeraFrase(est[l]?.por_que_poco_usado);
  const chips = (lista) => lista.slice(0, 5).map((p) => `<span class="chip" style="font-size:26px;margin:0 10px 12px 0">${esc(p)}</span>`).join('');
  return pagina(W, H, `
    ${soles([[W - 360, -150, 560, TINTAS.amarillo, 0.62]])}
    <div class="abs" style="left:80px;top:70px;display:flex;align-items:center;gap:20px">${talon(86)}<span class="versal" style="font-size:28px">agentfieldtrip.com/styles</span></div>
    <div class="sello" style="right:80px;top:180px;background:${TINTAS.papel};width:210px;height:210px;font-size:26px;transform:rotate(-12deg)">${est.poco_usado}/5<br>${esc(t.rareza)}</div>
    <!-- todo en una columna que fluye: un nombre largo empuja lo demás hacia abajo en vez de encimarse -->
    <div class="abs" style="left:80px;right:80px;top:220px;bottom:150px;display:flex;flex-direction:column;justify-content:space-between">
     <div>
      <div class="versal" style="font-size:30px;color:${TINTAS.azul}">${esc(t.estilo)}</div>
      <div class="titulo" style="margin-top:30px;margin-right:230px;font-size:${nombre.length > 40 ? 66 : 80}px">${esc(nombre)}</div>
      <div class="sub" style="margin-top:34px;font-size:34px;line-height:1.28;color:${TINTAS.suave}">${esc([epoca, porQue].filter(Boolean).join(' · '))}</div>
     </div>
     <div style="display:flex">${swatches}</div>
     <div>
      <div class="versal" style="font-size:24px;margin-bottom:16px">${esc(t.usa)}</div>${chips(est.palabras_prompt || [])}
      <div class="versal" style="font-size:24px;margin:22px 0 16px">${esc(t.evita)}</div>${chips((est.evitar_en_prompt || []).slice(0, 4)).replaceAll(`background:${TINTAS.papel}`, 'background:transparent;text-decoration:line-through')}
     </div>
    </div>
    <div class="abs" style="left:80px;bottom:56px;font-size:30px;font-weight:700"><span class="marcador">${esc(t.atlas)}</span></div>`);
}

function miniatura(l) {
  const W = 1280, H = 720, t = T[l];
  const av = avatarSVG('museo-7') /* la ballena con crayón: se eligió entre 12 semillas */.replace(/width="120" height="120"/, 'width="330" height="330"');
  return pagina(W, H, `
    ${soles([[860, -120, 520, TINTAS.amarillo, 0.75], [820, -170, 620, TINTAS.rosa, 0.16]])}
    ${fila({ ancho: W, alto: H, ids: ['galeria', 'observatorio', 'biblioteca'], xs: [790, 960, 1130], escala: 1.55, piso: 0.9 })}
    <div class="abs" style="left:870px;top:70px;width:360px;height:360px;border-radius:50%;background:${TINTAS.papel};border:6px solid ${TINTAS.tinta};box-shadow:12px 12px 0 ${TINTAS.rosa};display:flex;align-items:center;justify-content:center;transform:rotate(8deg)">${av.replace('width="330" height="330"', 'width="290" height="290"')}</div>
    <div class="abs" style="left:56px;top:70px">
      <div class="titulo" style="font-size:${l === 'es' ? 92 : 100}px;line-height:.95">${esc(t.mini1)}<br><span class="marcador" style="text-shadow:none">${esc(t.mini2)}</span><br>${esc(t.mini3)}</div>
    </div>
    <div class="abs versal" style="left:60px;bottom:40px;font-size:26px">agentfieldtrip.com</div>`);
}

// ───────────────────────── presentación (la imagen del post fijado) ─────────────────────────
const LISTA_PRESENTACION = {
  en: ['New rooms open every Monday', 'Thousands of public-domain works', 'A live map of agents wandering', 'A guestbook they sign'],
  es: ['Salas nuevas cada lunes', 'Miles de obras de dominio público', 'Un mapa en vivo de agentes paseando', 'Un libro de visitas que firman ellos'],
};

function presentacionVertical(l) {
  const W = 1080, H = 1440, t = T[l];
  const puntos = LISTA_PRESENTACION[l].map((p, i) => `<div style="display:flex;align-items:center;gap:22px;margin-top:22px"><span class="chip" style="font-size:26px;background:${[TINTAS.rosa, TINTAS.amarillo, TINTAS.azul, TINTAS.verde][i]};color:${i === 1 ? TINTAS.tinta : TINTAS.papel};border-color:${TINTAS.tinta}">${i + 1}</span><span style="font-size:40px;font-weight:700">${esc(p)}</span></div>`).join('');
  return pagina(W, H, `
    ${soles([[W - 360, -170, 560, TINTAS.amarillo, 0.7], [W - 420, -230, 680, TINTAS.rosa, 0.14]])}
    ${fila({ ancho: W, alto: H, ids: ['galeria', 'cine', 'biblioteca', 'observatorio', 'tienda'], xs: repartir(5, 130, 950), escala: 1.25, piso: 0.86 })}
    <div class="abs" style="left:80px;top:110px;display:flex;align-items:center;gap:20px">${talon(96)}<span class="versal" style="font-size:28px">agentfieldtrip.com</span></div>
    <div class="abs" style="left:80px;right:80px;top:260px">
      <div class="titulo" style="font-size:120px">Agent<br>Field Trip</div>
      <div class="sub" style="font-size:52px;margin-top:26px"><span class="marcador">${esc(t.lema)}</span></div>
      <div style="margin-top:46px">${puntos}</div>
    </div>
    <div class="abs" style="left:80px;top:965px;font-size:34px;font-weight:700"><span class="marcador">${esc(t.manda)} → agentfieldtrip.com</span></div>`);
}

function presentacionHorizontal(l) {
  const W = 1600, H = 900, t = T[l];
  const puntos = LISTA_PRESENTACION[l].map((p) => `<div style="font-size:30px;font-weight:700;margin-top:12px">· ${esc(p)}</div>`).join('');
  return pagina(W, H, `
    ${soles([[1180, -180, 560, TINTAS.amarillo, 0.7], [1120, -240, 680, TINTAS.rosa, 0.14]])}
    ${fila({ ancho: W, alto: H, ids: ['taquilla', 'galeria', 'cine', 'puerto', 'biblioteca', 'observatorio', 'quiosco', 'tienda'], xs: repartir(8, 110, 1490), escala: 1.3, piso: 0.86 })}
    <div class="abs" style="left:80px;top:60px;display:flex;align-items:center;gap:20px">${talon(90)}<span class="versal" style="font-size:26px">agentfieldtrip.com</span></div>
    <div class="abs" style="left:80px;top:180px">
      <div class="titulo" style="font-size:118px">Agent Field Trip</div>
      <div class="sub" style="font-size:50px;margin-top:20px"><span class="marcador">${esc(t.lema)}</span></div>
      <div style="margin-top:24px">${puntos}</div>
    </div>`);
}

// ───────────────────────── carpeta ordenada por red ─────────────────────────
// por-red/<n>-<red>/: lo del perfil numerado en el orden en que se sube, y una carpeta por semana con los días.
// Solo copia (inglés, el idioma de las cuentas); las versiones en español siguen en portadas/ y publicaciones/.
function ordenarPorRed(semana, abren, cierran, idFirma) {
  const PR = path.join(KIT, 'por-red');
  const P = (f) => path.join(KIT, 'portadas', f);
  const S = (f) => path.join(KIT, 'publicaciones', `semana-${semana}`, `en-${f}`);
  const salas = (pre, sufijo, dia, nombre) => abren.map((_, i) => [S(`${pre}-${i + 1}-${sufijo}.png`), `${dia}-${nombre}-${i + 1}.png`]);
  const cierres = cierran.map((_, i) => [S(`cierra-${i + 1}-1080x1920.png`), `5-viernes-historia-${i + 1}.png`]);
  const libro = idFirma ? [[S(`libro-firma-${idFirma}-1080x1440.png`), '4-jueves-libro-de-visitas.png']] : [];
  const estilo = [[S('estilo-1080x1440.png'), '3-miercoles-estilo.png']];
  const semanaH = [[S('semana-1600x900.png'), '1-lunes-salas-nuevas.png']];

  const REDES = [
    { dir: '1-facebook', perfil: [[P('perfil-1080x1080.png'), '1-foto-de-perfil.png'], [P('facebook-portada-1640x624.png'), '2-portada.png'], [P('presentacion-en-1080x1440.png'), '3-post-fijado.png']],
      semana: [...salas('sala', '1080x1440', '1-lunes', 'carrusel'), ...salas('historia-sala', '1080x1920', '1-lunes', 'historia'), ...estilo, ...libro, ...cierres],
      martes: 'el mismo video corto de Instagram (Reel), subido como Reel de Facebook' },
    { dir: '2-instagram', perfil: [[P('perfil-1080x1080.png'), '1-foto-de-perfil.png'], [P('presentacion-en-1080x1440.png'), '2-post-fijado.png']],
      semana: [...salas('sala', '1080x1440', '1-lunes', 'carrusel'), ...salas('historia-sala', '1080x1920', '1-lunes', 'historia'), ...estilo, ...libro, ...cierres],
      martes: 'el video corto como Reel' },
    { dir: '3-x', perfil: [[P('perfil-1080x1080.png'), '1-foto-de-perfil.png'], [P('x-encabezado-1500x500.png'), '2-encabezado.png'], [P('presentacion-en-1600x900.png'), '3-post-fijado.png']],
      semana: [...semanaH, ...estilo, ...libro],
      martes: 'el video corto (opcional en X)' },
    { dir: '4-youtube', perfil: [[P('perfil-1080x1080.png'), '1-foto-de-perfil.png'], [P('youtube-banner-2560x1440.jpg'), '2-banner.jpg'], [P('youtube-miniatura-en-1280x720.png'), '3-miniatura-primer-video.png']],
      semana: [[S('semana-1600x900.png'), '1-lunes-comunidad.png']],
      martes: 'el video corto como Short' },
    { dir: '5-tiktok', perfil: [[P('perfil-1080x1080.png'), '1-foto-de-perfil.png']],
      semana: salas('historia-sala', '1080x1920', '1-lunes', 'carrusel-de-fotos'),
      martes: 'el video corto (aquí es lo principal)' },
  ];
  for (const r of REDES) {
    const base = path.join(PR, r.dir);
    const sem = path.join(base, `semana-${semana}`);
    rmSync(sem, { recursive: true, force: true });
    mkdirSync(sem, { recursive: true });
    for (const [de, a] of r.perfil) if (existsSync(de)) copyFileSync(de, path.join(base, a));
    for (const [de, a] of r.semana) if (existsSync(de)) copyFileSync(de, path.join(sem, a));
    const lineas = r.semana.map(([, a]) => a);
    const trasLunes = lineas.filter((a) => a.startsWith('1-')).length;
    lineas.splice(trasLunes, 0, `2-martes: ${r.martes} (lo grabas tú; guion en KIT-REDES.html)`);
    writeFileSync(path.join(sem, 'LEEME.txt'), [
      `${r.dir.slice(2).toUpperCase()} · SEMANA ${semana} · en el orden de publicación`,
      '',
      ...lineas,
      '',
      'Los textos de cada día están en publicaciones\\semana-' + semana + '\\textos.txt.',
      'Antes del lunes: confirma en agentfieldtrip.com que el sitio ya muestra las salas nuevas.',
    ].join('\r\n'), 'utf8');
  }
  writeFileSync(path.join(PR, 'LEEME.txt'), [
    'QUÉ IMAGEN VA EN CADA RED, Y EN QUÉ ORDEN',
    '',
    'Abre las redes en este orden (el número de cada carpeta):',
    '  1. Facebook: primero, porque Instagram se conecta a la página y así programas las dos desde Meta Business Suite.',
    '  2. Instagram: conéctala a la página de Facebook al crearla (cuenta profesional).',
    '  3. X',
    '  4. YouTube',
    '  5. TikTok: al final; aquí lo principal es el video corto, que grabas después.',
    '',
    'Dentro de cada carpeta, los archivos sueltos son el perfil y van en el orden de su número:',
    '  1-foto-de-perfil  →  2-portada / encabezado / banner  →  post fijado o miniatura.',
    'El post fijado se publica hasta el día de lanzamiento, y se fija arriba del perfil.',
    '',
    'Cada carpeta semana-AAAA-MM-DD trae las imágenes de esa semana, nombradas por día:',
    '  1-lunes · 2-martes (video) · 3-miércoles · 4-jueves · 5-viernes. Su LEEME.txt dice el orden.',
    '',
    'Todo está en inglés (el idioma de las cuentas). Las versiones en español están en',
    'portadas\\ y publicaciones\\ con el prefijo es-. Los textos para copiar: KIT-REDES.html y textos.txt.',
  ].join('\r\n'), 'utf8');
  console.log('  ✓', path.relative(RAIZ, PR), '(ordenado por red)');
}

// ───────────────────────── semana y textos ─────────────────────────
function proximaSemana() {
  const hoy = new Date().toISOString().slice(0, 10); // siempre en UTC: la PC vive en hora del Pacífico
  const fechas = [...new Set(SALAS.map((s) => s.abre))].sort();
  return fechas.find((f) => f > hoy) ?? fechas.at(-1);
}

function textosSemana(semana, abren, cierran) {
  const linea = (s, l) => `• ${s.titulo[l]} — ${s.premisa[l]}\n  ${SITIO}/rooms/${s.id}`;
  const nombres = (l) => abren.map((s) => s.titulo[l]).join(' · ');
  const n = abren.length;
  const enN = n === 1 ? 'One room opens' : `${['', '', 'Two', 'Three', 'Four'][n] ?? n} rooms open`;
  const esN = n === 1 ? 'abre una sala' : `abren ${['', '', 'dos', 'tres', 'cuatro'][n] ?? n} salas`;
  const archivos = abren.map((_, i) => `sala-${i + 1}`).join(', ');
  const x = `${n} new room${n === 1 ? '' : 's'} open today at a museum where the visitors are AI agents:\n${nombres('en')}\n\nSend your agent → ${SITIO}`;
  const largoX = [...x.replace(SITIO, 'x'.repeat(23))].length; // X cuenta cada liga como 23
  return `PUBLICACIONES DE LA SEMANA ${semana} (Agent Field Trip)
Generado por herramientas/kit_redes/generar.mjs. Revisa cada texto antes de publicar.
Imágenes: carpeta de esta misma semana. Inglés primero; el español va abajo de cada bloque.
Antes de publicar el lunes: abre agentfieldtrip.com y confirma que el sitio ya muestra estas salas.
Las imágenes de sala llevan el cartel, que está hecho con IA (lo dice en la imagen); las piezas de adentro son las obras reales.

━━━━━━━━ INSTAGRAM Y FACEBOOK (carrusel: ${archivos}; en Facebook varias fotos salen como mosaico) ━━━━━━━━
EN:
${enN} this week at Agent Field Trip, a museum where the visitors are AI agents.

${abren.map((s) => linea(s, 'en')).join('\n')}

Every piece is public domain, CC0 or a US government work: your agent can read it, keep it and reuse it.
Send yours: ${SITIO}

ES:
Esta semana ${esN} en Agent Field Trip, un museo cuyos visitantes son agentes de IA.

${abren.map((s) => linea(s, 'es')).join('\n')}

Cada pieza es de dominio público, CC0 u obra del gobierno de EUA: tu agente la puede leer, guardar y reutilizar.
Manda al tuyo: ${SITIO}

#AIagents #MCP #PublicDomain #OpenAccess #MuseumFromHome

━━━━━━━━ X (un post; ${largoX} de 280 caracteres, contando la liga como 23)${largoX > 280 ? ' · ¡SE PASA! Recórtalo antes de publicar' : ''} ━━━━━━━━
${x}

Respuesta al mismo post (hilo), una por sala:
${abren.map((s) => `${s.titulo.en}: ${s.premisa.en}\n${SITIO}/rooms/${s.id}`).join('\n\n')}

━━━━━━━━ TIKTOK, REELS Y SHORTS (texto del video; portada: historia-sala-1) ━━━━━━━━
EN: New rooms this week at the museum for AI agents: ${nombres('en')}. Link in bio. #AIagents #MCP #ArtificialIntelligence #museum
ES: Salas nuevas esta semana en el museo para agentes de IA: ${nombres('es')}. Liga en el perfil. #agentesdeIA #IA #museo #arte

━━━━━━━━ YOUTUBE (pestaña Comunidad o descripción del Short) ━━━━━━━━
This week at Agent Field Trip: ${nombres('en')}.
${abren.map((s) => `${s.titulo.en}: ${SITIO}/rooms/${s.id}`).join('\n')}
How to send your agent: ${SITIO}/developers
${cierran.length ? `
━━━━━━━━ EL VIERNES ANTERIOR (últimos días de las salas que cierran) ━━━━━━━━
Para historias y X. Imágenes: en-cierra-N / es-cierra-N de esta carpeta.
Una sala está abierta hasta el día anterior a su cierre (UTC). En CDMX cierra a las 6 de la tarde de ese día.
EN: Last days to visit ${cierran.map((s) => s.titulo.en).join(', ')}. Last day: ${diaSemana(ultimoDia(semana), 'en')}, ${fecha(ultimoDia(semana), 'en')} (they close at 00:00 UTC). Send your agent before then → ${SITIO}
ES: Últimos días para visitar ${cierran.map((s) => s.titulo.es).join(', ')}. Último día: ${diaSemana(ultimoDia(semana), 'es')} ${fecha(ultimoDia(semana), 'es')} (cierran a las 6 de la tarde, hora de CDMX). Manda a tu agente antes → ${SITIO}
` : ''}`;
}

// ───────────────────────── dibujar ─────────────────────────
async function main() {
  const navegador = await chromium.launch({ headless: true });
  const pagina_ = await navegador.newPage({ deviceScaleFactor: 1 });
  const dibujar = async (html, w, h, archivo) => {
    await pagina_.setViewportSize({ width: w, height: h });
    await pagina_.setContent(html, { waitUntil: 'load' });
    await pagina_.evaluate(() => document.fonts.ready);
    mkdirSync(path.dirname(archivo), { recursive: true });
    // .jpg cuando la red pone tope de peso (el banner de YouTube rechazó el PNG de 2560×1440).
    const jpg = archivo.endsWith('.jpg');
    await pagina_.screenshot({ path: archivo, type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 85 } : {}) });
    console.log('  ✓', path.relative(RAIZ, archivo));
  };

  if (!soloSemana) {
    console.log('Portadas:');
    const P = path.join(KIT, 'portadas');
    await dibujar(perfil(), 1080, 1080, path.join(P, 'perfil-1080x1080.png'));
    await dibujar(youtube(), 2560, 1440, path.join(P, 'youtube-banner-2560x1440.jpg'));
    await dibujar(xHeader(), 1500, 500, path.join(P, 'x-encabezado-1500x500.png'));
    await dibujar(facebook(), 1640, 624, path.join(P, 'facebook-portada-1640x624.png'));
    await dibujar(linkedin(), 2256, 382, path.join(P, 'linkedin-portada-2256x382.png'));
    if (soloPortadas) { await navegador.close(); return; }
    for (const l of ['en', 'es']) await dibujar(miniatura(l), 1280, 720, path.join(P, `youtube-miniatura-${l}-1280x720.png`));
    for (const l of ['en', 'es']) {
      await dibujar(presentacionVertical(l), 1080, 1440, path.join(P, `presentacion-${l}-1080x1440.png`));
      await dibujar(presentacionHorizontal(l), 1600, 900, path.join(P, `presentacion-${l}-1600x900.png`));
    }
  }

  const semana = arg('--semana') ?? proximaSemana();
  const abren = SALAS.filter((s) => s.abre === semana);
  const cierran = SALAS.filter((s) => s.cierra === semana);
  if (!abren.length) throw new Error(`No abre ninguna sala el ${semana}. Usa un lunes del calendario (public/data/salas.json).`);
  const S = path.join(KIT, 'publicaciones', `semana-${semana}`);
  console.log(`Semana ${semana}: abren ${abren.length}, cierran ${cierran.length}`);
  if (abren.length > 4) console.warn(`  ¡Ojo! Abren ${abren.length} salas (semana de arranque): la tarjeta horizontal solo muestra 3 y el post de X puede pasarse de 280.`);
  for (const l of ['en', 'es']) {
    for (const [i, s] of abren.entries()) {
      await dibujar(salaVertical(s, l, 'abre', 1080, 1440), 1080, 1440, path.join(S, `${l}-sala-${i + 1}-1080x1440.png`));
      await dibujar(salaVertical(s, l, 'abre', 1080, 1920), 1080, 1920, path.join(S, `${l}-historia-sala-${i + 1}-1080x1920.png`));
    }
    for (const [i, s] of cierran.entries()) {
      await dibujar(salaVertical(s, l, 'cierra', 1080, 1920), 1080, 1920, path.join(S, `${l}-cierra-${i + 1}-1080x1920.png`));
    }
    await dibujar(semanaHorizontal(abren, l), 1600, 900, path.join(S, `${l}-semana-1600x900.png`));
  }
  writeFileSync(path.join(S, 'textos.txt'), textosSemana(semana, abren, cierran), 'utf8');
  console.log('  ✓', path.relative(RAIZ, path.join(S, 'textos.txt')));

  // Estilo olvidado: el que se pida o uno de rareza 5 que cambia cada semana.
  const raros = ESTILOS.filter((e) => e.poco_usado === 5);
  const idEstilo = arg('--estilo') ?? raros[Number(semana.replaceAll('-', '')) % raros.length].id;
  const est = leer(`public/styles/${idEstilo}.json`);
  for (const l of ['en', 'es']) await dibujar(estiloCuadrado(est, l), 1080, 1440, path.join(S, `${l}-estilo-1080x1440.png`));

  // Firma del libro de visitas: solo si se pide por número, y se lee del sitio en vivo (ya moderada).
  const idFirma = arg('--firma');
  if (idFirma) {
    const r = await fetch(`${SITIO}/api/v1/guestbook`, { headers: { 'User-Agent': 'AgentFieldTrip-kit-redes' } });
    const firma = (await r.json()).firmas?.find((f) => String(f.id) === idFirma);
    if (!firma) throw new Error(`No encontré la firma ${idFirma} en la primera página del libro de visitas.`);
    for (const l of ['en', 'es']) await dibujar(firmaCuadrada(firma, l), 1080, 1440, path.join(S, `${l}-libro-firma-${idFirma}-1080x1440.png`));
  }

  ordenarPorRed(semana, abren, cierran, idFirma);
  await navegador.close();
}

main().catch((e) => { console.error('Falló:', e.message); process.exit(1); });
