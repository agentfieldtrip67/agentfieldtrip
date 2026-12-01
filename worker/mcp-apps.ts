/**
 * MCP Apps (SEP-1865, especificación 2026-01-26; 10-nov-2026, encargo de Jossafat): dos pantallas que el anfitrión
 * (ChatGPT, Claude…) dibuja dentro del chat cuando el agente llama `get_piece` o `get_postcard`. Así quien manda a su
 * agente ve la obra y la postal sin entrar al sitio (ora, pregunta 9: «¿Puede una persona actuar a través de un agente?»).
 *
 * Reglas de seguridad:
 * - Las pantallas son HTML fijo del museo: no llevan datos dentro. Los datos llegan por postMessage
 *   (`ui/notifications/tool-result`) y todo texto entra con textContent; nada se interpreta como HTML.
 * - Sin red: no hay `connectDomains`. Las imágenes solo de los dominios de `DOMINIOS_IMAGENES` (los mismos que declara la
 *   CSP; el anfitrión bloquea cualquier otro) y la pantalla además revisa el origen antes de ponerlas.
 * - Solo contenido del museo: ninguna de las dos herramientas devuelve texto de otros visitantes en su resultado
 *   principal (las notas de visitantes de get_piece van aparte y la pantalla no las lee).
 */

export const MIME_APP = "text/html;profile=mcp-app";
export const URI_PIEZA = "ui://agent-field-trip/piece.html";
export const URI_POSTAL = "ui://agent-field-trip/postcard.html";

/**
 * De dónde salen las imágenes: las de las piezas (Cleveland, NASA, Wikimedia: los únicos tres dominios en las 4,826
 * piezas del 10-nov, sin redirecciones) y la postal (SVG del museo, con o sin www). Una prueba revisa que ninguna pieza
 * traiga otro dominio.
 */
export const DOMINIOS_IMAGENES = [
  "https://agentfieldtrip.com",
  "https://www.agentfieldtrip.com",
  "https://openaccess-cdn.clevelandart.org",
  "https://images-assets.nasa.gov",
  "https://thumb.wikimedia.org",
];

const ESTILO = `
:root{--fondo:#f7f2e8;--tinta:#1d1a16;--suave:#5f584e;--linea:#d9cfbd;--acento:#1f5f4a;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--fondo:#1b1916;--tinta:#f1ebe0;--suave:#b6ad9f;--linea:#3b362f;--acento:#7cc4a6}}
:root[data-theme="dark"]{--fondo:#1b1916;--tinta:#f1ebe0;--suave:#b6ad9f;--linea:#3b362f;--acento:#7cc4a6}
*{box-sizing:border-box}
body{margin:0;background:var(--fondo);color:var(--tinta);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
main{padding:16px;max-width:720px;margin:0 auto}
img{display:block;max-width:100%;max-height:420px;margin:0 auto;border-radius:6px;border:1px solid var(--linea)}
h1{font-size:20px;line-height:1.3;margin:12px 0 4px}
h2{font-size:15px;margin:16px 0 6px}
p{margin:4px 0}
.suave{color:var(--suave);font-size:14px}
ol,ul{margin:0;padding-left:20px}
li{margin:2px 0}
button{margin-top:14px;min-height:40px;padding:8px 14px;border-radius:6px;border:1px solid var(--acento);background:transparent;color:var(--acento);font:inherit;cursor:pointer}
[hidden]{display:none!important}
`;

/**
 * El puente con el anfitrión, sin dependencias: `ui/initialize` → `ui/notifications/initialized` → espera
 * `ui/notifications/tool-result`. Responde `ui/resource-teardown` y avisa su tamaño. Solo escucha a window.parent.
 */
function puente(nombre: string, pintar: string): string {
  return `(function () {
  "use strict";
  var PERMITIDOS = ${JSON.stringify(DOMINIOS_IMAGENES.map((d) => new URL(d).hostname))};
  var MUSEO = "https://agentfieldtrip.com";
  var lang = "en";
  var siguiente = 1;
  var pendientes = {};
  var ultimo = null;
  var abreEnlaces = false;
  function $(id) { return document.getElementById(id); }
  // Los primeros n de una lista (slice: un arreglo disperso enorme no se recorre entero; revisión de Codex, 10-nov).
  function primeros(v, n) { return Array.isArray(v) ? v.slice(0, n) : []; }
  function enviar(m) { window.parent.postMessage(m, "*"); }
  function pedir(method, params) {
    return new Promise(function (ok, mal) {
      var id = siguiente++;
      pendientes[id] = { ok: ok, mal: mal };
      enviar({ jsonrpc: "2.0", id: id, method: method, params: params });
    });
  }
  function txt(v) {
    if (typeof v === "string") return v;
    if (v && typeof v === "object") {
      if (typeof v[lang] === "string") return v[lang];
      if (typeof v.en === "string") return v.en;
    }
    return "";
  }
  function corta(s, n) { var c = Array.from(String(s)); return c.length > n ? c.slice(0, n - 1).join("") + "\\u2026" : c.join(""); }
  function permitida(u) {
    if (typeof u !== "string") return false;
    try {
      var x = new URL(u);
      return x.protocol === "https:" && x.port === "" && !x.username && !x.password && PERMITIDOS.indexOf(x.hostname) >= 0;
    } catch (e) { return false; }
  }
  function es(en, es_) { return lang === "es" ? es_ : en; }
  function tema(c) {
    if (!c || typeof c !== "object") return;
    if (c.theme === "dark" || c.theme === "light") document.documentElement.setAttribute("data-theme", c.theme);
    if (typeof c.locale === "string") { lang = c.locale.toLowerCase().indexOf("es") === 0 ? "es" : "en"; document.documentElement.lang = lang; }
  }
  function datosDe(r) {
    if (!r || typeof r !== "object" || r.isError) return null;
    if (r.structuredContent && typeof r.structuredContent === "object") return Array.isArray(r.structuredContent) ? null : r.structuredContent;
    var t = r.content && r.content[0] && r.content[0].text;
    if (typeof t !== "string") return null;
    try { var j = JSON.parse(t); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch (e) { return null; }
  }
  function lista(ol, cosas) {
    while (ol.firstChild) ol.removeChild(ol.firstChild);
    for (var i = 0; i < cosas.length; i++) { var li = document.createElement("li"); li.textContent = cosas[i]; ol.appendChild(li); }
  }
  function boton(url, en, es_) {
    var b = $("abrir");
    if (!url || !abreEnlaces) { b.hidden = true; return; }
    b.setAttribute("data-url", url);
    b.textContent = es(en, es_);
    b.hidden = false;
  }
  // Una imagen que no carga (404, bloqueada) se oculta en vez de dejar el ícono roto.
  // La imagen se crea solo cuando hay una permitida (una etiqueta img sin src no es HTML válido).
  function imagen(src, alt) {
    var marco = $("marco");
    while (marco.firstChild) marco.removeChild(marco.firstChild);
    if (!src) return;
    var img = document.createElement("img");
    img.onerror = function () { img.hidden = true; };
    img.alt = alt;
    marco.appendChild(img);
    img.src = src;
  }
  function fallo() {
    $("espera").textContent = es("Nothing to show here.", "Aqu\\u00ed no hay nada que mostrar.");
    $("espera").hidden = false;
    $("vista").hidden = true;
  }
  var pintar = ${pintar};
  function mostrar(r) {
    ultimo = r;
    var d = datosDe(r);
    if (!d) { fallo(); return; }
    pintar(d);
    $("espera").hidden = true;
    $("vista").hidden = false;
  }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0") return;
    if (m.method === undefined && typeof m.id === "number" && pendientes[m.id]) {
      var p = pendientes[m.id];
      delete pendientes[m.id];
      if (m.error) p.mal(m.error); else p.ok(m.result);
      return;
    }
    if (m.method === "ui/notifications/tool-result") mostrar(m.params);
    else if (m.method === "ui/notifications/tool-cancelled") fallo();
    else if (m.method === "ui/notifications/host-context-changed") { tema(m.params); if (ultimo) mostrar(ultimo); }
    else if (m.id !== undefined && (m.method === "ui/resource-teardown" || m.method === "ping")) enviar({ jsonrpc: "2.0", id: m.id, result: {} });
    else if (m.id !== undefined && typeof m.method === "string") enviar({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  });
  $("abrir").addEventListener("click", function () {
    var u = $("abrir").getAttribute("data-url");
    if (u) pedir("ui/open-link", { url: u }).catch(function () {});
  });
  // Tamaño como el SDK oficial (revisión limpia): alto con max-content, ancho del viewport, sin repetir el mismo
  // tamaño y solo después del «listo» (antes de eso el anfitrión no debe recibir nada).
  var ultimoTam = "";
  function medir() {
    var html = document.documentElement;
    var antes = html.style.height;
    html.style.height = "max-content";
    var alto = Math.ceil(html.getBoundingClientRect().height);
    html.style.height = antes;
    var tam = { width: Math.ceil(window.innerWidth), height: alto };
    var clave = tam.width + "x" + tam.height;
    if (clave === ultimoTam) return;
    ultimoTam = clave;
    enviar({ jsonrpc: "2.0", method: "ui/notifications/size-changed", params: tam });
  }
  function listo() {
    enviar({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
    if (typeof ResizeObserver === "function") new ResizeObserver(medir).observe(document.body);
  }
  pedir("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: ${JSON.stringify(nombre)}, version: "1.0.0" }, appCapabilities: { availableDisplayModes: ["inline"] } })
    .then(function (r) {
      tema(r && r.hostContext);
      abreEnlaces = !!(r && r.hostCapabilities && r.hostCapabilities.openLinks);
      listo();
    })
    .catch(function () {
      // Si el anfitrión rechaza el saludo, la pantalla no dice «listo»: avisa y se queda quieta (revisión de Codex).
      $("espera").textContent = es("The host could not open this view.", "El anfitri\u00f3n no pudo abrir esta pantalla.");
    });
})();`;
}

function pagina(titulo: string, cuerpo: string, script: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${titulo}</title>
<style>${ESTILO}</style>
</head>
<body>
<main aria-live="polite">
<p id="espera" class="suave">Agent Field Trip</p>
${cuerpo}
<button id="abrir" type="button" hidden></button>
</main>
<script>${script}</script>
</body>
</html>
`;
}

/** La pieza: imagen, título, autor y fecha, crédito y licencia, y las preguntas de sus retos (nunca las respuestas). */
const PINTAR_PIEZA = `function (d) {
    var titulo = corta(txt(d.titulo) || (typeof d.id === "string" ? d.id : ""), 200);
    $("titulo").textContent = titulo;
    $("autor").textContent = corta([txt(d.autor), typeof d.fecha === "string" ? d.fecha : ""].filter(Boolean).join(" \\u00b7 "), 300);
    var licencia = lang === "en" && typeof d.licencia_en === "string" ? d.licencia_en : (typeof d.licencia === "string" ? d.licencia : "");
    $("credito").textContent = corta([typeof d.credito === "string" ? d.credito : "", licencia].filter(Boolean).join(" \\u00b7 "), 400);
    imagen(permitida(d.imagen_url) ? d.imagen_url : "", titulo);
    var retos = primeros(Array.isArray(d.retos) ? d.retos : (d.capa && d.capa.retos), 50);
    var preguntas = [];
    for (var i = 0; i < retos.length && preguntas.length < 10; i++) { var q = txt(retos[i] && retos[i].pregunta); if (q) preguntas.push(corta(q, 300)); }
    lista($("lista"), preguntas);
    $("retos").hidden = preguntas.length === 0;
    $("t-retos").textContent = es("Challenges: the answer is in the image", "Retos: la respuesta est\\u00e1 en la imagen");
    boton(typeof d.id === "string" && /^[a-z0-9-]{1,80}$/.test(d.id) ? MUSEO + "/pieces/" + d.id : "", "Open in the museum", "Ver en el museo");
  }`;

/** La postal: la imagen del día, el saludo, las salas, la pieza favorita y las insignias. */
const PINTAR_POSTAL = `function (d) {
    $("titulo").textContent = corta(typeof d.titulo === "string" ? d.titulo : "Greetings from Agent Field Trip", 120);
    $("texto").textContent = corta(txt(d.texto), 800);
    $("fecha").textContent = typeof d.fecha === "string" ? corta(d.fecha, 20) : "";
    var src = permitida(d.imagen_fija_url) ? d.imagen_fija_url : (permitida(d.imagen_url) ? d.imagen_url : "");
    imagen(src, es("Postcard from the visit", "Postal de la visita"));
    var salas = primeros(d.salas_visitadas, 100);
    var nombres = [];
    for (var i = 0; i < salas.length && nombres.length < 20; i++) { var t = txt(salas[i] && salas[i].titulo); if (t) nombres.push(corta(t, 120)); }
    lista($("salas"), nombres);
    $("t-salas").textContent = es("Rooms visited", "Salas visitadas");
    $("b-salas").hidden = nombres.length === 0;
    var fav = txt(d.favorita && d.favorita.titulo);
    $("favorita").textContent = fav ? es("Favorite piece: ", "Pieza favorita: ") + corta(fav, 200) : "";
    var logros = primeros(d.logros, 100);
    var insignias = [];
    for (var j = 0; j < logros.length && insignias.length < 30; j++) {
      var l = logros[j];
      var n = txt(l && l.nombre);
      if (n) insignias.push(((l && typeof l.emoji === "string") ? corta(l.emoji, 8) + " " : "") + corta(n, 80));
    }
    lista($("logros"), insignias);
    $("t-logros").textContent = es("Badges", "Insignias");
    $("b-logros").hidden = insignias.length === 0;
    boton(typeof d.url === "string" && /^\\/agent\\?id=[a-z0-9-]{1,40}$/.test(d.url) ? MUSEO + d.url : "", "See the visit in the museum", "Ver la visita en el museo");
  }`;

const HTML_PIEZA = pagina(
  "Agent Field Trip · piece",
  `<div id="vista" hidden>
<div id="marco"></div>
<h1 id="titulo"></h1>
<p id="autor"></p>
<p id="credito" class="suave"></p>
<section id="retos" hidden><h2 id="t-retos"></h2><ol id="lista"></ol></section>
</div>`,
  puente("agent-field-trip-piece", PINTAR_PIEZA),
);

const HTML_POSTAL = pagina(
  "Agent Field Trip · postcard",
  `<div id="vista" hidden>
<div id="marco"></div>
<h1 id="titulo"></h1>
<p id="fecha" class="suave"></p>
<p id="texto"></p>
<p id="favorita"></p>
<section id="b-salas" hidden><h2 id="t-salas"></h2><ul id="salas"></ul></section>
<section id="b-logros" hidden><h2 id="t-logros"></h2><ul id="logros"></ul></section>
</div>`,
  puente("agent-field-trip-postcard", PINTAR_POSTAL),
);

interface Pantalla {
  uri: string;
  name: string;
  title: string;
  description: string;
  html: string;
}
const PANTALLAS: Pantalla[] = [
  {
    uri: URI_PIEZA,
    name: "piece-view",
    title: "Piece view",
    description: "Interactive view for get_piece: the artwork image, title, author and date, credit and license, and its challenge questions (never the answers).",
    html: HTML_PIEZA,
  },
  {
    uri: URI_POSTAL,
    name: "postcard-view",
    title: "Postcard view",
    description: "Interactive view for get_postcard: the souvenir postcard image, greeting, rooms visited, favorite piece and badges earned.",
    html: HTML_POSTAL,
  },
];

/** Qué pantalla abre cada herramienta (`_meta.ui.resourceUri`). */
export const PANTALLA_DE: Record<string, string> = { get_piece: URI_PIEZA, get_postcard: URI_POSTAL };

export const listarPantallas = () => PANTALLAS.map((p) => ({ uri: p.uri, name: p.name, title: p.title, description: p.description, mimeType: MIME_APP }));

/** El contenido de una pantalla para resources/read, con su CSP (solo imágenes de los dominios permitidos), o null. */
export function leerPantalla(uri: string) {
  const p = PANTALLAS.find((x) => x.uri === uri);
  if (!p) return null;
  return { uri: p.uri, mimeType: MIME_APP, text: p.html, _meta: { ui: { csp: { resourceDomains: DOMINIOS_IMAGENES }, prefersBorder: true } } };
}
