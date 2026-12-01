/**
 * Rotación semanal sobre el HTML estático (auditoría Codex H7; el plan se calcula en el build, en src/lib/rotacion.ts).
 * Las páginas traen a todas las salas candidatas de las próximas semanas; cada elemento dice en `data-semanas` en qué
 * semanas (lunes UTC) se ve. Aquí solo se lee eso:
 *
 * - lo que no toca esta semana se QUITA del HTML (así lo ve bien cualquier lector, haga o no caso de `hidden`);
 * - a lo que sí toca se le quita el `hidden` del build;
 * - las cuentas (`data-cuentas`) se escriben en el texto;
 * - la imagen de las 3 primeras de cada lista carga primero (`data-prioridad`);
 * - la semana elegida se anota en <meta name="rotacion" data-semana> para que el navegador pinte lo mismo al hidratar.
 *
 * Sin la meta (o con fechas raras) no se toca nada.
 */

/** Páginas que pasan por aquí. */
export const PAGINAS_ROTATIVAS = new Set(["/", "/rooms", "/map", "/zones/gallery", "/zones/observatory"]);

import { lunesDe } from "../src/lib/semanas";

export { lunesDe };
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Semana que se muestra: el lunes de hoy, dentro del plan del build (antes de la primera, la primera; después, la última). */
export function semanaDelPlan(meta: string | null, hoy: string): string | null {
  const [primera, ultima] = (meta ?? "").split(" ");
  if (!primera || !ultima || !FECHA.test(primera) || !FECHA.test(ultima) || primera > ultima) return null;
  const lunes = lunesDe(hoy);
  return lunes < primera ? primera : lunes > ultima ? ultima : lunes;
}

/**
 * Días que faltan para el fin del plan: el lunes de su última semana, de ahí en adelante la portada ya no avanza (se
 * queda en esa semana). Negativo o 0 = ya se acabó. null = sin meta o con fechas raras. Misma lectura que semanaDelPlan.
 */
export function diasDelPlan(meta: string | null, hoy: string): number | null {
  const [primera, ultima] = (meta ?? "").split(" ");
  if (!primera || !ultima || !FECHA.test(primera) || !FECHA.test(ultima) || primera > ultima || !FECHA.test(hoy)) return null;
  return Math.round((Date.parse(`${ultima}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
}

const lista = (v: string | null) => (v ? v.split(" ") : []);

/** «2026-11-02:12 2026-11-09:10» → el número de esa semana. */
export function cuentaDe(v: string | null, semana: string): string | null {
  for (const par of lista(v)) {
    const [w, n] = par.split(":");
    if (w === semana && /^\d{1,7}$/.test(n ?? "")) return n;
  }
  return null;
}

/**
 * Aplica la rotación de hoy a una página HTML. El resultado no se debe guardar en el navegador más que unos minutos
 * ni revalidar con el ETag del archivo estático (que no cambia entre semanas).
 */
export function rotarHtml(resp: Response, hoy: string): Response {
  if (typeof HTMLRewriter === "undefined" || !(resp.headers.get("content-type") ?? "").includes("text/html")) return resp;
  let semana: string | null = null;
  // Pila de «¿la imagen de este elemento va con prioridad?» para las <img> que están adentro.
  const prioridad: boolean[] = [];
  const salida = new HTMLRewriter()
    .on('meta[name="rotacion"]', {
      element(el) {
        semana = semanaDelPlan(el.getAttribute("content"), hoy);
        if (semana) el.setAttribute("data-semana", semana);
      },
    })
    .on("[data-semanas]", {
      element(el) {
        if (!semana) return;
        if (!lista(el.getAttribute("data-semanas")).includes(semana)) {
          el.remove();
          return;
        }
        el.removeAttribute("hidden");
        const p = el.getAttribute("data-prioridad");
        if (p !== null) {
          prioridad.push(lista(p).includes(semana));
          el.onEndTag(() => void prioridad.pop());
        }
      },
    })
    .on("[data-semanas] img", {
      element(img) {
        if (!semana || !prioridad.length) return;
        if (prioridad[prioridad.length - 1]) {
          img.setAttribute("loading", "eager");
          img.setAttribute("fetchpriority", "high");
        } else {
          img.setAttribute("loading", "lazy");
          img.removeAttribute("fetchpriority");
        }
      },
    })
    .on("[data-cuentas]", {
      element(el) {
        const n = semana ? cuentaDe(el.getAttribute("data-cuentas"), semana) : null;
        if (n !== null) el.setInnerContent(n);
      },
    })
    .transform(resp);
  const h = new Headers(salida.headers);
  h.delete("etag");
  h.delete("last-modified");
  h.set("cache-control", "public, max-age=300");
  return new Response(salida.body, { status: salida.status, headers: h });
}

/** Petición al asset sin cabeceras condicionales: un 304 dejaría al navegador con la lista de otra semana. */
export function sinCondicionales(request: Request): Request {
  const h = new Headers(request.headers);
  h.delete("if-none-match");
  h.delete("if-modified-since");
  return new Request(request.url, { method: request.method, headers: h });
}
