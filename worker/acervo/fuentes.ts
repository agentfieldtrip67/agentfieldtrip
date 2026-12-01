/**
 * Un adaptador por fuente. Cada uno:
 *  - arma su petición (con el `getJson` del contexto, que ya pone User-Agent propio, señal de tiempo y topes),
 *  - exige la forma esperada de la respuesta (si no la tiene, LANZA: la fuente queda en «error», no en «vacía»),
 *  - traduce la licencia que declara la fuente a LicenciaLibre y DESCARTA lo que no pueda traducir,
 *  - devuelve resultados ya limpios (texto plano, URLs https).
 * Hay además un filtro final común en buscar.ts (lista blanca), por si un adaptador se equivoca.
 */
import { creditoDeTerceros, idSeguro, licenciaDeUrlCC, limpiarTexto, limpiarUrlHttps } from "./limpieza";
import type { LicenciaLibre, ResultadoVivo, TipoMaterial } from "./tipos";

export const LICENCIA_URL: Record<LicenciaLibre, string> = {
  CC0: "https://creativecommons.org/publicdomain/zero/1.0/",
  PDM: "https://creativecommons.org/publicdomain/mark/1.0/",
  "US-GOV": "https://www.usa.gov/government-works",
  "PD-US": "https://www.gutenberg.org/policy/permission.html",
};

export const AVISO_GUTENBERG = "Public domain in the USA; check your country.";

export interface Ctx {
  /** Consulta normalizada (la que escribió la persona). */
  q: string;
  /** Consulta para enviar: igual a `q`, más « map» si el tipo es mapa. */
  qBusqueda: string;
  /** `qBusqueda` solo con letras, números y espacios: para motores con sintaxis propia (Lucene, Solr). */
  qLimpia: string;
  tipo: TipoMaterial | null;
  /** Cuántos resultados pedirle a la fuente. */
  pedir: number;
  /** Llave de la fuente, si la necesita (nunca se registra ni se devuelve). */
  llave?: string;
  getJson(url: string, init?: { method?: string; headers?: Record<string, string>; body?: unknown }): Promise<unknown>;
  cache: Cache | null;
  ahora(): number;
}

export interface Fuente {
  id: string;
  nombre: string;
  tipos: TipoMaterial[];
  llave?: "SMITHSONIAN_LLAVE" | "EUROPEANA_LLAVE";
  portada: string;
  descripcion: { en: string; es: string };
  buscar(ctx: Ctx): Promise<ResultadoVivo[]>;
}

// --- Ayudas de forma -------------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const esObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const dato = (x: unknown): Obj => (esObj(x) ? x : {});
function exigeObj(x: unknown, donde: string): Obj {
  if (!esObj(x)) throw new Error(`forma inesperada: ${donde}`);
  return x;
}
function exigeArr(x: unknown, donde: string): unknown[] {
  if (!Array.isArray(x)) throw new Error(`forma inesperada: ${donde}`);
  return x;
}
const primero = (x: unknown): unknown => (Array.isArray(x) ? x[0] : x);
const cadena = (x: unknown): string | undefined => (typeof x === "string" && x.trim() ? x : undefined);
const aTexto = (x: unknown): string | undefined => (typeof x === "number" && Number.isFinite(x) ? String(x) : cadena(x));
const tipoImagen = (ctx: Ctx): TipoMaterial => (ctx.tipo === "mapa" ? "mapa" : "imagen");

interface Parte {
  idLocal: unknown;
  tipo: TipoMaterial;
  titulo: unknown;
  autor?: unknown;
  fecha?: unknown;
  licencia: LicenciaLibre;
  urlOriginal: unknown;
  imagen?: unknown;
  archivo?: unknown;
  aviso?: string;
}

/** Arma un resultado limpio; null si falta lo indispensable (id, título o un original https). */
function armar(f: { id: string; nombre: string }, p: Parte): ResultadoVivo | null {
  const id = idSeguro(f.id, p.idLocal);
  const titulo = limpiarTexto(p.titulo, 200);
  const original = limpiarUrlHttps(p.urlOriginal);
  if (!id || !titulo || !original) return null;
  const r: ResultadoVivo = {
    id, fuente: f.id, fuente_nombre: f.nombre, tipo: p.tipo, titulo, licencia: p.licencia,
    licencia_url: LICENCIA_URL[p.licencia], url_original: original,
  };
  const autor = limpiarTexto(p.autor, 120);
  if (autor) r.autor = autor;
  const fecha = limpiarTexto(p.fecha, 120);
  if (fecha) r.fecha = fecha;
  const imagen = limpiarUrlHttps(p.imagen);
  if (imagen) r.imagen_url = imagen;
  const archivo = limpiarUrlHttps(p.archivo);
  if (archivo) r.archivo_url = archivo;
  if (p.aviso) r.aviso_licencia = p.aviso;
  return r;
}

function lista(...xs: (ResultadoVivo | null)[]): ResultadoVivo[] {
  return xs.filter((x): x is ResultadoVivo => x !== null);
}

function consultaUrl(base: string, params: Record<string, string | number | undefined>): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v));
  return u.href;
}

const CON_IMAGEN: TipoMaterial[] = ["imagen", "mapa"];

// --- Museos (imagen) -------------------------------------------------------------------------------------------------

const cma: Fuente = {
  id: "cma", nombre: "Cleveland Museum of Art", tipos: ["imagen"], portada: "https://openaccess-cdn.clevelandart.org/1953.262/1953.262_web.jpg",
  descripcion: {
    en: "Cleveland Museum of Art Open Access: artworks dedicated to the public domain under CC0, with images.",
    es: "Acceso abierto del Museo de Arte de Cleveland: obras con imagen dedicadas al dominio público (CC0).",
  },
  async buscar(ctx) {
    const url = consultaUrl("https://openaccess-api.clevelandart.org/api/artworks/", {
      q: ctx.qBusqueda, cc0: 1, has_image: 1, limit: ctx.pedir,
      fields: "id,title,creation_date,creators,images,url,share_license_status",
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "cma");
    return lista(...exigeArr(cuerpo.data, "cma.data").map((x) => {
      const o = dato(x);
      if (o.share_license_status !== "CC0") return null;
      return armar(this, {
        idLocal: o.id, tipo: "imagen", titulo: o.title, autor: dato(primero(o.creators)).description, fecha: o.creation_date,
        licencia: "CC0", urlOriginal: o.url, imagen: dato(dato(o.images).web).url,
      });
    }));
  },
};

const aic: Fuente = {
  id: "aic", nombre: "Art Institute of Chicago", tipos: ["imagen"], portada: "https://www.artic.edu/iiif/2/3192ae4d-ffca-fe91-af12-2ca681f43e13/full/400,/0/default.jpg",
  descripcion: {
    en: "Art Institute of Chicago: public-domain artworks (is_public_domain); the museum releases their images under CC0.",
    es: "Instituto de Arte de Chicago: obras en dominio público; el museo libera sus imágenes bajo CC0.",
  },
  async buscar(ctx) {
    // Ojo: en GET, `q` combinado con el filtro de dominio público NO filtra (solo ordena y el total sigue en 62,119).
    // La forma que sí respeta la consulta es el cuerpo de Elasticsearch con bool.must + bool.filter.
    const cuerpo = exigeObj(await ctx.getJson("https://api.artic.edu/api/v1/artworks/search", {
      method: "POST",
      headers: { "AIC-User-Agent": UA },
      body: {
        query: { bool: {
          must: [{ multi_match: { query: ctx.qBusqueda, fields: ["title", "artist_title", "subject_titles", "description"] } }],
          filter: [{ term: { is_public_domain: true } }, { exists: { field: "image_id" } }],
        } },
        fields: ["id", "title", "artist_display", "date_display", "image_id", "is_public_domain"],
        limit: ctx.pedir,
      },
    }), "aic");
    return lista(...exigeArr(cuerpo.data, "aic.data").map((x) => {
      const o = dato(x);
      const imagenId = cadena(o.image_id);
      if (o.is_public_domain !== true || !imagenId || !/^[0-9a-f-]{8,64}$/i.test(imagenId)) return null;
      return armar(this, {
        idLocal: o.id, tipo: "imagen", titulo: o.title, autor: cadena(o.artist_display)?.split("\n")[0], fecha: o.date_display,
        licencia: "CC0", urlOriginal: `https://www.artic.edu/artworks/${encodeURIComponent(String(o.id))}`,
        imagen: `https://www.artic.edu/iiif/2/${imagenId}/full/400,/0/default.jpg`,
      });
    }));
  },
};

const wellcome: Fuente = {
  id: "wellcome", nombre: "Wellcome Collection", tipos: [...CON_IMAGEN], portada: "https://iiif.wellcomecollection.org/image/V0024365/full/400,/0/default.jpg",
  descripcion: {
    en: "Wellcome Collection: historical medicine, science and natural-history images marked CC0 or Public Domain Mark.",
    es: "Colección Wellcome: imágenes históricas de medicina, ciencia e historia natural marcadas CC0 o Public Domain Mark.",
  },
  async buscar(ctx) {
    const url = consultaUrl("https://api.wellcomecollection.org/catalogue/v2/images", {
      query: ctx.qBusqueda, "locations.license": "cc-0,pdm", pageSize: ctx.pedir,
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "wellcome");
    const mapa: Record<string, LicenciaLibre> = { "cc-0": "CC0", pdm: "PDM" };
    return lista(...exigeArr(cuerpo.results, "wellcome.results").map((x) => {
      const o = dato(x);
      const miniatura = dato(o.thumbnail);
      const enLocacion = dato(dato(primero(o.locations)).license).id;
      const enMiniatura = dato(miniatura.license).id;
      const ids = [enLocacion, enMiniatura].filter((v) => v !== undefined);
      if (!ids.length || ids.some((v) => typeof v !== "string" || !(v in mapa))) return null;
      const licencia = mapa[String(enMiniatura ?? enLocacion)];
      const fuenteObra = dato(o.source);
      const info = cadena(miniatura.url);
      return armar(this, {
        idLocal: o.id, tipo: tipoImagen(ctx), titulo: fuenteObra.title, licencia,
        urlOriginal: `https://wellcomecollection.org/works/${encodeURIComponent(String(fuenteObra.id ?? ""))}`,
        imagen: info?.endsWith("/info.json") ? info.replace(/\/info\.json$/, "/full/400,/0/default.jpg") : undefined,
      });
    }));
  },
};

const smk: Fuente = {
  id: "smk", nombre: "SMK, National Gallery of Denmark", tipos: [...CON_IMAGEN], portada: "https://iip-thumb.smk.dk/iiif/jp2/jw827g864_kks4204.tif.jp2/full/!400,/0/default.jpg",
  descripcion: {
    en: "SMK (Denmark): artworks flagged public_domain with images, under the Public Domain Mark.",
    es: "SMK (Dinamarca): obras marcadas como dominio público y con imagen, bajo la Public Domain Mark.",
  },
  async buscar(ctx) {
    const url = consultaUrl("https://api.smk.dk/api/v1/art/search/", {
      keys: ctx.qBusqueda, filters: "[has_image:true],[public_domain:true]", offset: 0, rows: ctx.pedir, lang: "en",
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "smk");
    return lista(...exigeArr(cuerpo.items, "smk.items").map((x) => {
      const o = dato(x);
      if (o.public_domain !== true) return null;
      const derechos = cadena(o.rights)?.toLowerCase();
      let licencia: LicenciaLibre;
      if (!derechos) licencia = "PDM"; // public_domain === true y sin declaración aparte
      else {
        const cc = licenciaDeUrlCC(derechos);
        if (!cc) return null;
        licencia = cc;
      }
      const titulos = Array.isArray(o.titles) ? o.titles.map(dato) : [];
      const titulo = (titulos.find((t) => !t.language || /^en/i.test(String(t.language))) ?? titulos[0] ?? {}).title;
      return armar(this, {
        idLocal: o.object_number ?? o.id, tipo: tipoImagen(ctx), titulo, autor: dato(primero(o.production)).creator,
        fecha: dato(primero(o.production_date)).period, licencia, urlOriginal: o.frontend_url,
        // La miniatura de SMK viene a 1024 px; para una tarjeta bastan 400.
        imagen: typeof o.image_thumbnail === "string" ? o.image_thumbnail.replace("/full/!1024,/", "/full/!400,/") : undefined,
      });
    }));
  },
};

const mia: Fuente = {
  id: "mia", nombre: "Minneapolis Institute of Art", tipos: ["imagen"], portada: "https://1.api.artsmia.org/42326.jpg",
  descripcion: {
    en: "Minneapolis Institute of Art: objects with rights_type 'Public Domain' and a fully displayable image.",
    es: "Instituto de Arte de Mineápolis: objetos con derechos «Public Domain» y una imagen que se puede mostrar completa.",
  },
  async buscar(ctx) {
    const url = consultaUrl(`https://search.artsmia.org/${encodeURIComponent(ctx.qBusqueda)}`, {
      size: ctx.pedir, filters: 'rights_type:"Public Domain"',
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "mia");
    const golpes = exigeArr(dato(cuerpo.hits).hits, "mia.hits.hits");
    return lista(...golpes.map((g) => {
      const o = dato(dato(g)._source);
      if (o.rights_type !== "Public Domain" || o.image !== "valid" || cadena(o.image_copyright)) return null;
      if (o.Rights_Image_Display !== undefined && o.Rights_Image_Display !== "Full") return null;
      const id = aTexto(o.id);
      if (!id || !/^\d{1,9}$/.test(id)) return null;
      return armar(this, {
        idLocal: id, tipo: "imagen", titulo: o.title, autor: o.artist, fecha: o.dated, licencia: "PDM",
        urlOriginal: `https://collections.artsmia.org/art/${id}`, imagen: `https://1.api.artsmia.org/${id}.jpg`,
      });
    }));
  },
};

// --- Archivos y repositorios generales --------------------------------------------------------------------------------

const nasa: Fuente = {
  id: "nasa", nombre: "NASA Image and Video Library", tipos: [...CON_IMAGEN, "sonido", "pelicula"],
  portada: "https://images-assets.nasa.gov/image/PIA24439/PIA24439~medium.jpg",
  descripcion: {
    en: "NASA Image and Video Library: US government works. Items that mention ©, copyright or courtesy, and logos or insignia, are dropped.",
    es: "Biblioteca de imágenes y video de la NASA: obras del gobierno de EE. UU. Se descarta lo que mencione ©, copyright o courtesy, los logos e insignias, y lo acreditado a ESA, JAXA y otros terceros.",
  },
  async buscar(ctx) {
    const medio = ctx.tipo === "sonido" ? "audio" : ctx.tipo === "pelicula" ? "video" : "image";
    const url = consultaUrl("https://images-api.nasa.gov/search", { q: ctx.qBusqueda, media_type: medio, page_size: ctx.pedir * 2 });
    const cuerpo = exigeObj(await ctx.getJson(url), "nasa");
    const items = exigeArr(dato(cuerpo.collection).items, "nasa.collection.items");
    return lista(...items.map((it) => {
      const item = dato(it);
      const d = dato(primero(item.data));
      const nasaId = cadena(d.nasa_id);
      if (!nasaId) return null;
      const texto = JSON.stringify(d).toLowerCase();
      if (texto.includes("©") || texto.includes("copyright") || texto.includes("courtesy")) return null;
      // ESA/Hubble (CC BY), JAXA y otros terceros aparecen en la biblioteca de la NASA: no son obra del gobierno de EUA.
      if (creditoDeTerceros(texto)) return null;
      // Los logos e insignias de la NASA tienen su propio régimen de uso: no son material libre.
      if (/\b(logo|logos|insignia|emblem)\b/.test(texto.replace(/[^\p{L}\p{N}\s]/gu, " "))) return null;
      const tipo: TipoMaterial | null = d.media_type === "image" ? tipoImagen(ctx) : d.media_type === "audio" ? "sonido" : d.media_type === "video" ? "pelicula" : null;
      if (!tipo) return null;
      const vista = (Array.isArray(item.links) ? item.links : []).map(dato).find((l) => l.rel === "preview");
      return armar(this, {
        idLocal: nasaId, tipo, titulo: d.title, autor: d.photographer ?? d.secondary_creator ?? d.center ?? "NASA",
        fecha: cadena(d.date_created)?.slice(0, 10), licencia: "US-GOV",
        urlOriginal: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`, imagen: vista?.href,
      });
    }));
  },
};

const MEDIATYPE_IA: Record<string, TipoMaterial> = { movies: "pelicula", audio: "sonido", texts: "libro", image: "imagen" };
const IA_POR_TIPO: Partial<Record<TipoMaterial, string>> = { pelicula: "movies", sonido: "audio", libro: "texts", imagen: "image", mapa: "image" };

function licenciaIA(v: unknown): LicenciaLibre | null {
  const urls = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && x.length > 0);
  if (!urls.length) return null;
  const todas = urls.map((u): LicenciaLibre | null => {
    return licenciaDeUrlCC(u);
  });
  return todas.some((x) => x === null) ? null : todas[0];
}

const ia: Fuente = {
  id: "ia", nombre: "Internet Archive", tipos: [...CON_IMAGEN, "pelicula", "sonido", "libro"],
  portada: "https://archive.org/services/img/Linux_Disaster_Recovery_With_Rear_",
  descripcion: {
    en: "Internet Archive: films, audio, books and images whose uploader marked a CC0 or Public Domain Mark licence URL.",
    es: "Internet Archive: películas, audio, libros e imágenes cuyo autor marcó una licencia CC0 o Public Domain Mark.",
  },
  async buscar(ctx) {
    if (!ctx.qLimpia) return [];
    const medio = ctx.tipo ? IA_POR_TIPO[ctx.tipo] : undefined;
    const clase = medio ? `mediatype:${medio}` : "(mediatype:movies OR mediatype:audio OR mediatype:texts OR mediatype:image)";
    const u = new URL("https://archive.org/advancedsearch.php");
    u.searchParams.set("q", `(${ctx.qLimpia}) AND (licenseurl:*publicdomain* OR licenseurl:*zero*) AND ${clase}`);
    for (const campo of ["identifier", "title", "creator", "date", "licenseurl", "mediatype"]) u.searchParams.append("fl[]", campo);
    u.searchParams.set("rows", String(ctx.pedir));
    u.searchParams.set("output", "json");
    const cuerpo = exigeObj(await ctx.getJson(u.href), "ia");
    return lista(...exigeArr(dato(cuerpo.response).docs, "ia.response.docs").map((x) => {
      const o = dato(x);
      const licencia = licenciaIA(o.licenseurl);
      const identificador = cadena(o.identifier);
      if (!licencia || !identificador || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/.test(identificador)) return null;
      const tipo = ctx.tipo ?? MEDIATYPE_IA[String(primero(o.mediatype))];
      if (!tipo) return null;
      return armar(this, {
        idLocal: identificador, tipo, titulo: o.title, autor: primero(o.creator), fecha: cadena(o.date)?.slice(0, 10), licencia,
        urlOriginal: `https://archive.org/details/${identificador}`, imagen: `https://archive.org/services/img/${identificador}`,
      });
    }));
  },
};

const LICENCIAS_COMMONS: Record<string, LicenciaLibre> = {
  cc0: "CC0", "cc0 1.0": "CC0", "cc0 1.0 universal": "CC0",
  "public domain": "PDM", "public domain mark": "PDM", pdm: "PDM", "pdm 1.0": "PDM",
};

const commons: Fuente = {
  id: "commons", nombre: "Wikimedia Commons", tipos: [...CON_IMAGEN], portada: "https://upload.wikimedia.org/wikipedia/commons/thumb/9/97/Ship_at_the_entrance_of_Tokyo_port.jpg/400px-Ship_at_the_entrance_of_Tokyo_port.jpg",
  descripcion: {
    en: "Wikimedia Commons: only files whose declared licence is exactly CC0, Public domain or PDM (never BY or SA).",
    es: "Wikimedia Commons: solo archivos cuya licencia declarada es exactamente CC0, Public domain o PDM (nunca BY ni SA).",
  },
  async buscar(ctx) {
    if (!ctx.qLimpia) return [];
    const url = consultaUrl("https://commons.wikimedia.org/w/api.php", {
      action: "query", format: "json", generator: "search",
      gsrsearch: `${ctx.qLimpia} incategory:CC-Zero|Public_domain filetype:bitmap`, gsrnamespace: 6, gsrlimit: ctx.pedir * 2,
      prop: "imageinfo", iiprop: "url|extmetadata|mime", iiurlwidth: 400,
      iiextmetadatafilter: "LicenseShortName|Artist|ObjectName|DateTimeOriginal",
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "commons");
    if (cuerpo.error) throw new Error("commons: error de la API");
    const paginas = cuerpo.query === undefined ? [] : Object.values(exigeObj(dato(cuerpo.query).pages, "commons.query.pages"));
    paginas.sort((a, b) => Number(dato(a).index ?? 0) - Number(dato(b).index ?? 0));
    return lista(...paginas.map((p) => {
      const pagina = dato(p);
      const info = dato(primero(pagina.imageinfo));
      const meta = dato(info.extmetadata);
      const corta = cadena(dato(meta.LicenseShortName).value)?.trim().toLowerCase();
      const licencia = corta ? LICENCIAS_COMMONS[corta] : undefined;
      if (!licencia || !String(info.mime ?? "").startsWith("image/")) return null;
      // Commons a veces marca como CC0 o PD archivos de ESA/Hubble (CC BY) u otros terceros: se descartan.
      if (creditoDeTerceros(pagina.title, dato(meta.Artist).value, dato(meta.ObjectName).value)) return null;
      const nombre = cadena(pagina.title)?.replace(/^File:/i, "").replace(/\.[A-Za-z0-9]{2,5}$/, "");
      return armar(this, {
        idLocal: pagina.pageid, tipo: tipoImagen(ctx), titulo: dato(meta.ObjectName).value ?? nombre, autor: dato(meta.Artist).value,
        fecha: dato(meta.DateTimeOriginal).value, licencia, urlOriginal: info.descriptionurl, imagen: info.thumburl,
      });
    }));
  },
};

const openverse: Fuente = {
  id: "openverse", nombre: "Openverse", tipos: [...CON_IMAGEN, "sonido"], portada: "https://api.openverse.org/v1/images/25e6e4ff-4f35-407e-9485-05d1cd565d09/thumb/",
  descripcion: {
    en: "Openverse (anonymous): CC0 and Public Domain Mark audio and images aggregated from Freesound, Wikimedia and others (nothing from Flickr). Its image search is sometimes unstable.",
    es: "Openverse (anónimo): audio e imágenes CC0 y Public Domain Mark reunidos de Freesound, Wikimedia y otros (nada de Flickr). Su búsqueda de imágenes a veces falla.",
  },
  async buscar(ctx) {
    const clases = ctx.tipo === "sonido" ? ["audio"] : ctx.tipo ? ["images"] : ["audio", "images"];
    const mapa: Record<string, LicenciaLibre> = { cc0: "CC0", pdm: "PDM" };
    const una = async (clase: string): Promise<ResultadoVivo[]> => {
      const url = consultaUrl(`https://api.openverse.org/v1/${clase}/`, { q: ctx.qBusqueda, license: "cc0,pdm", page_size: ctx.pedir });
      const cuerpo = exigeObj(await ctx.getJson(url), `openverse.${clase}`);
      return lista(...exigeArr(cuerpo.results, "openverse.results").map((x) => {
        const o = dato(x);
        const licencia = typeof o.license === "string" ? mapa[o.license.toLowerCase()] : undefined;
        if (!licencia || o.mature === true) return null;
        // Desde Flickr no se distingue el dominio público real de «sin restricciones conocidas» (Flickr Commons): fuera.
        if (String(o.source ?? "").toLowerCase().includes("flickr") || String(o.provider ?? "").toLowerCase().includes("flickr")) return null;
        const audio = clase === "audio";
        return armar(this, {
          idLocal: o.id, tipo: audio ? "sonido" : tipoImagen(ctx), titulo: o.title, autor: o.creator, licencia,
          // La ficha de Openverse, que enlaza al original: el sitio de origen lo declara quien sube (auditoría A2).
          urlOriginal: `https://openverse.org/${audio ? "audio" : "image"}/${encodeURIComponent(String(o.id ?? ""))}`, imagen: cadena(o.thumbnail) ?? (audio ? undefined : o.url), archivo: audio ? o.url : undefined,
        });
      }));
    };
    const parciales = await Promise.allSettled(clases.map(una));
    const buenos = parciales.filter((p): p is PromiseFulfilledResult<ResultadoVivo[]> => p.status === "fulfilled");
    if (!buenos.length) throw (parciales[0] as PromiseRejectedResult).reason;
    return buenos.flatMap((p) => p.value);
  },
};

const gutendex: Fuente = {
  id: "gutendex", nombre: "Project Gutenberg (Gutendex)", tipos: ["libro"], portada: "https://www.gutenberg.org/cache/epub/1212/pg1212.cover.medium.jpg",
  descripcion: {
    en: "Project Gutenberg through Gutendex: books flagged copyright=false. Public domain in the USA only; check your country. It is slow and often times out.",
    es: "Proyecto Gutenberg vía Gutendex: libros con copyright=false. Dominio público solo en EE. UU.; revisa tu país. Es lenta y a menudo agota el tiempo.",
  },
  async buscar(ctx) {
    const cuerpo = exigeObj(await ctx.getJson(consultaUrl("https://gutendex.com/books/", { search: ctx.qBusqueda })), "gutendex");
    return lista(...exigeArr(cuerpo.results, "gutendex.results").slice(0, ctx.pedir * 2).map((x) => {
      const o = dato(x);
      if (o.copyright !== false) return null; // true o null (sin saber) = no entra
      const formatos = dato(o.formats);
      return armar(this, {
        idLocal: o.id, tipo: "libro", titulo: o.title, autor: dato(primero(o.authors)).name, licencia: "PD-US",
        urlOriginal: `https://www.gutenberg.org/ebooks/${encodeURIComponent(String(o.id))}`, imagen: formatos["image/jpeg"],
        archivo: formatos["application/epub+zip"], aviso: AVISO_GUTENBERG,
      });
    }));
  },
};

// --- 3D y texturas ----------------------------------------------------------------------------------------------------

interface EntradaPH { id: string; type: number; name: string; tags: string[]; categories: string[]; autores: string; fecha: string; popularidad: number }
const CLAVE_CATALOGO_PH = "https://acervo.local/polyhaven-catalogo";
const DIA_MS = 86_400_000;

async function catalogoPolyHaven(ctx: Ctx): Promise<EntradaPH[]> {
  if (ctx.cache) {
    try {
      const guardado = await ctx.cache.match(new Request(CLAVE_CATALOGO_PH));
      if (guardado) {
        const o = dato(await guardado.json());
        if (typeof o.expira === "number" && ctx.ahora() < o.expira && Array.isArray(o.items)) return o.items as EntradaPH[];
      }
    } catch { /* la caché es un extra: si falla se pide de nuevo */ }
  }
  const cuerpo = exigeObj(await ctx.getJson("https://api.polyhaven.com/assets"), "polyhaven");
  const items: EntradaPH[] = [];
  for (const [id, valor] of Object.entries(cuerpo)) {
    const o = dato(valor);
    if (typeof o.type !== "number" || typeof o.name !== "string") continue;
    items.push({
      id, type: o.type, name: o.name,
      tags: (Array.isArray(o.tags) ? o.tags : []).filter((t): t is string => typeof t === "string").slice(0, 12),
      categories: [...(Array.isArray(o.categories) ? o.categories : []), o.category].filter((t): t is string => typeof t === "string").slice(0, 8),
      autores: Object.keys(dato(o.authors)).slice(0, 3).join(", "),
      fecha: typeof o.date_published === "number" ? new Date(o.date_published * 1000).toISOString().slice(0, 10) : "",
      popularidad: typeof o.download_count === "number" ? o.download_count : 0,
    });
  }
  if (!items.length) throw new Error("polyhaven: catálogo vacío");
  if (ctx.cache) {
    try {
      await ctx.cache.put(new Request(CLAVE_CATALOGO_PH), new Response(JSON.stringify({ expira: ctx.ahora() + DIA_MS, items }), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" },
      }));
    } catch { /* idem */ }
  }
  return items;
}

const polyhaven: Fuente = {
  id: "polyhaven", nombre: "Poly Haven", tipos: ["3d", "textura"], portada: "https://cdn.polyhaven.com/asset_img/thumbs/Barrel_01.png?width=400&height=400",
  descripcion: {
    en: "Poly Haven: every asset is CC0 (3D models, textures, HDRIs). The catalog is filtered locally by name, tags and categories.",
    es: "Poly Haven: todo es CC0 (modelos 3D, texturas y cielos HDRI). El catálogo se filtra localmente por nombre, etiquetas y categorías.",
  },
  async buscar(ctx) {
    const catalogo = await catalogoPolyHaven(ctx);
    const palabras = ctx.qLimpia.toLowerCase().split(" ").filter(Boolean);
    if (!palabras.length) return [];
    const quiere = (t: number) => (ctx.tipo === "3d" ? t === 2 : ctx.tipo === "textura" ? t === 0 || t === 1 : t === 0 || t === 1 || t === 2);
    const coincide = catalogo.filter((e) => {
      if (!quiere(e.type)) return false;
      const pajar = `${e.id} ${e.name} ${e.tags.join(" ")} ${e.categories.join(" ")}`.toLowerCase();
      return palabras.every((p) => pajar.includes(p));
    }).sort((a, b) => b.popularidad - a.popularidad);
    return lista(...coincide.slice(0, ctx.pedir).map((e) => armar(this, {
      idLocal: e.id, tipo: e.type === 2 ? "3d" : "textura", titulo: e.name, autor: e.autores, fecha: e.fecha, licencia: "CC0",
      urlOriginal: `https://polyhaven.com/a/${encodeURIComponent(e.id)}`,
      imagen: `https://cdn.polyhaven.com/asset_img/thumbs/${encodeURIComponent(e.id)}.png?width=400&height=400`,
    })));
  },
};

const ambientcg: Fuente = {
  id: "ambientcg", nombre: "ambientCG", tipos: ["textura"], portada: "https://acg-media.struffelproductions.com/file/ambientCG-Web/media/thumbnail/256-PNG/Ground111.png",
  descripcion: {
    en: "ambientCG: PBR materials, HDRIs and decals, all CC0, with a direct download.",
    es: "ambientCG: materiales PBR, cielos HDRI y calcomanías, todo CC0 y con descarga directa.",
  },
  async buscar(ctx) {
    const url = consultaUrl("https://ambientcg.com/api/v2/full_json", { q: ctx.qBusqueda, limit: ctx.pedir, include: "downloadData,imageData" });
    const cuerpo = exigeObj(await ctx.getJson(url), "ambientcg");
    return lista(...exigeArr(cuerpo.foundAssets, "ambientcg.foundAssets").map((x) => {
      const o = dato(x);
      const id = cadena(o.assetId);
      if (!id || /3d|model/i.test(String(o.dataType ?? ""))) return null;
      const bajadas = dato(dato(dato(dato(o.downloadFolders).default).downloadFiletypeCategories).zip).downloads;
      const zips = (Array.isArray(bajadas) ? bajadas : []).map(dato);
      const elegida = zips.find((d) => d.attribute === "1K-JPG") ?? zips[0];
      const previa = dato(o.previewImage);
      return armar(this, {
        idLocal: id, tipo: "textura", titulo: cadena(o.displayName) ?? id, fecha: cadena(o.releaseDate)?.slice(0, 10), licencia: "CC0",
        urlOriginal: o.shortLink ?? `https://ambientcg.com/a/${encodeURIComponent(id)}`, imagen: previa["256-PNG"] ?? previa["128-PNG"],
        archivo: elegida?.fullDownloadPath ?? elegida?.downloadLink,
      });
    }));
  },
};

const sketchfab: Fuente = {
  id: "sketchfab", nombre: "Sketchfab", tipos: ["3d"], portada: "https://media.sketchfab.com/models/3bb6e09e48384b849a04b60a1fc504ae/thumbnails/8b9b5024abeb4fd0aa0a9a5b1c343fcb/a8561f4893c4429fa50d2278b326a8fa.jpeg",
  descripcion: {
    en: "Sketchfab: downloadable 3D models whose licence label is CC0. Downloading requires a Sketchfab login, so only the viewer link is given.",
    es: "Sketchfab: modelos 3D descargables cuya licencia dice CC0. Descargar pide cuenta de Sketchfab, así que solo se da el enlace al visor.",
  },
  async buscar(ctx) {
    const url = consultaUrl("https://api.sketchfab.com/v3/search", { type: "models", q: ctx.qBusqueda, license: "cc0", downloadable: "true", count: ctx.pedir });
    const cuerpo = exigeObj(await ctx.getJson(url), "sketchfab");
    return lista(...exigeArr(cuerpo.results, "sketchfab.results").map((x) => {
      const o = dato(x);
      const etiqueta = cadena(dato(o.license).label);
      if (!etiqueta || !/^cc0\b/i.test(etiqueta.trim())) return null;
      const miniaturas = (Array.isArray(dato(o.thumbnails).images) ? (dato(o.thumbnails).images as unknown[]) : []).map(dato)
        .filter((m) => typeof m.width === "number" && typeof m.url === "string");
      const ordenadas = miniaturas.sort((a, b) => Number(a.width) - Number(b.width));
      const imagen = (ordenadas.find((m) => Number(m.width) >= 400) ?? ordenadas[ordenadas.length - 1])?.url;
      return armar(this, {
        idLocal: o.uid, tipo: "3d", titulo: o.name, autor: dato(o.user).displayName, fecha: cadena(o.publishedAt)?.slice(0, 10), licencia: "CC0",
        urlOriginal: o.viewerUrl, imagen,
      });
    }));
  },
};

// --- Con llave -------------------------------------------------------------------------------------------------------------

const si: Fuente = {
  id: "si", nombre: "Smithsonian Open Access", tipos: [...CON_IMAGEN], llave: "SMITHSONIAN_LLAVE",
  portada: "https://ids.si.edu/ids/deliveryService?id=NASM-NASM2020-11296",
  descripcion: {
    en: "Smithsonian Open Access (free api.data.gov key): images whose media record says usage.access = CC0. Records that are only CC0 metadata (no CC0 image) are dropped.",
    es: "Smithsonian Open Access (llave gratis de api.data.gov): imágenes cuyo registro dice usage.access = CC0. Se descartan los registros que solo tienen metadatos CC0 y no imagen CC0.",
  },
  async buscar(ctx) {
    if (!ctx.llave || !ctx.qLimpia) return [];
    const url = consultaUrl("https://api.si.edu/openaccess/api/v1.0/search", {
      // media_usage:CC0 filtra en el servidor: sin él, 44 de cada 50 fichas venían sin imagen libre (comprobado 5-nov).
      q: `${ctx.qLimpia} AND online_media_type:"Images" AND media_usage:CC0`, rows: ctx.pedir, api_key: ctx.llave,
    });
    const cuerpo = exigeObj(await ctx.getJson(url), "si");
    return lista(...exigeArr(dato(cuerpo.response).rows, "si.response.rows").map((x) => {
      const fila = dato(x);
      const contenido = dato(fila.content);
      const dnr = dato(contenido.descriptiveNonRepeating);
      const medios = dato(dnr.online_media).media;
      const medio = (Array.isArray(medios) ? medios : []).map(dato)
        .find((m) => m.type === "Images" && dato(m.usage).access === "CC0");
      if (!medio) return null; // metadatos CC0 sin imagen CC0: no hay nada que ofrecer
      const libre = dato(contenido.freetext);
      const id = cadena(dnr.record_ID) ?? cadena(fila.id);
      const miniatura = limpiarUrlHttps(medio.thumbnail ?? medio.content);
      let imagen: string | undefined;
      if (miniatura) {
        const u = new URL(miniatura);
        u.searchParams.set("max", "400"); // algunas ya traen max=150: se reemplaza, no se duplica
        imagen = u.toString();
      }
      return armar(this, {
        idLocal: id, tipo: tipoImagen(ctx), titulo: fila.title, autor: dato(primero(libre.name)).content,
        fecha: dato(primero(libre.date)).content, licencia: "CC0",
        urlOriginal: `https://collections.si.edu/search/detail/${encodeURIComponent(String(fila.url ?? ""))}`.replace(/%3A/gi, ":"),
        imagen,
      });
    }));
  },
};

const TIPO_EUROPEANA: Partial<Record<TipoMaterial, string>> = { imagen: "IMAGE", mapa: "IMAGE", sonido: "SOUND", pelicula: "VIDEO", libro: "TEXT", "3d": "3D" };
const DESDE_EUROPEANA: Record<string, TipoMaterial> = { IMAGE: "imagen", SOUND: "sonido", VIDEO: "pelicula", TEXT: "libro", "3D": "3d" };

const europeana: Fuente = {
  id: "europeana", nombre: "Europeana", tipos: [...CON_IMAGEN, "sonido", "pelicula", "libro", "3d"], llave: "EUROPEANA_LLAVE",
  portada: "https://api.europeana.eu/thumbnail/v2/url.json?uri=http%3A%2F%2Fdigicult-web.digicult-verbund.de%2Fentity-resources%2Fimages%2Fdigicult-web-mkg%2F1%2FP1984.471.jpg&type=IMAGE",
  descripcion: {
    en: "Europeana (free key): European cultural heritage whose rights statement is CC0 or Public Domain Mark. The key travels in the X-Api-Key header.",
    es: "Europeana (llave gratis): patrimonio cultural europeo cuya declaración de derechos es CC0 o Public Domain Mark. La llave viaja en la cabecera X-Api-Key.",
  },
  async buscar(ctx) {
    if (!ctx.llave || !ctx.qLimpia) return [];
    const u = new URL("https://api.europeana.eu/record/v2/search.json");
    u.searchParams.set("query", ctx.qLimpia);
    u.searchParams.append("qf", "RIGHTS:*publicdomain* OR RIGHTS:*zero*");
    const tipoFuente = ctx.tipo ? TIPO_EUROPEANA[ctx.tipo] : undefined;
    if (tipoFuente) u.searchParams.append("qf", `TYPE:${tipoFuente}`);
    u.searchParams.set("media", "true");
    u.searchParams.set("rows", String(ctx.pedir));
    u.searchParams.set("profile", "standard");
    const cuerpo = exigeObj(await ctx.getJson(u.href, { headers: { "X-Api-Key": ctx.llave } }), "europeana");
    if (cuerpo.success === false) throw new Error("europeana: la API respondió success=false");
    return lista(...exigeArr(cuerpo.items, "europeana.items").map((x) => {
      const o = dato(x);
      const derechos = cadena(primero(o.rights))?.toLowerCase() ?? "";
      const licencia: LicenciaLibre | null = licenciaDeUrlCC(derechos);
      const id = cadena(o.id)?.replace(/^\/+/, "");
      const natural = DESDE_EUROPEANA[String(o.type)];
      if (!licencia || !id || !natural) return null;
      const tipo: TipoMaterial = ctx.tipo === "mapa" && natural === "imagen" ? "mapa" : natural;
      if (ctx.tipo && tipo !== ctx.tipo) return null;
      const autor = cadena(primero(o.dcCreator));
      return armar(this, {
        idLocal: id, tipo, titulo: primero(o.title), autor: autor && !/^https?:/i.test(autor) ? autor : undefined, fecha: primero(o.year),
        licencia, urlOriginal: `https://www.europeana.eu/item/${id}`, imagen: primero(o.edmPreview),
        archivo: natural === "imagen" ? undefined : primero(o.edmIsShownBy),
      });
    }));
  },
};

export const UA = "AgentFieldTrip/1.0 (+https://agentfieldtrip.com/for-agents)";

/** Orden fijo: es el orden del round-robin y el de `fuentes` en la respuesta. */
export const FUENTES: Fuente[] = [cma, aic, nasa, ia, wellcome, smk, mia, commons, openverse, gutendex, polyhaven, ambientcg, sketchfab, si, europeana];
