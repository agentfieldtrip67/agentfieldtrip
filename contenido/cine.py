r"""Cine: películas de FedFlix (Internet Archive) con licencia CC0 o Public Domain Mark.

Solo datos del archivo, sin IA. Las películas NO se copian: se enlazan a archive.org.
Salida: datos/cine.json. Solo exportar.py la lleva a export/ y public/, con las correcciones a mano de correcciones.json.

Uso:  .venv\Scripts\python.exe cine.py [--n 240] [--paginas 8]
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import requests

AQUI = Path(__file__).resolve().parent
UA = {"User-Agent": "museo-agentes/0.1 (prototipo personal)"}
API = "https://archive.org/advancedsearch.php"
CAMPOS = ["identifier", "title", "description", "year", "date", "runtime", "licenseurl", "subject", "downloads"]
RUIDO = {"public.resource.org", "fedflix", "public domain", "movies"}  # etiquetas de carga, no temas
PROHIBIDAS = ("©", "copyright", "courtesy", "all rights reserved", "used with permission")
# Uso no comercial o permiso de terceros: la obra no es del dominio público, aunque la ficha diga CC0.
# Se evalúa SIEMPRE sobre título + descripción ORIGINALES (la limpieza borra estas frases).
_RE_TERCEROS = re.compile(
    r"non[\s\-]?commercial|"
    r"\b(?:published|posted|uploaded|reproduced|used|shared|distributed|included)\s+(?:here\s+)?(?:with|by)\s+(?:the\s+)?(?:kind\s+)?permission|"
    r"\bpermission\s+(?:of|from)\b|\bpermission\s+is\s+granted\b|\bby\s+permission\b|\bcourtesy\s+of\b")
ORIGINALES = AQUI / "datos" / "cine.original.json"  # {id: descripción original normalizada}; nunca se publica


def licencia(url: str) -> tuple[str, str] | None:
    """CC0 o Public Domain Mark; cualquier otra cosa (incluida la marca vieja «publicdomain/») se descarta."""
    u = (url or "").lower().replace("http://", "https://")
    if "creativecommons.org/publicdomain/zero" in u or "creativecommons.org/licenses/publicdomain/zero" in u:
        return "CC0-1.0", url
    if "creativecommons.org/publicdomain/mark" in u:
        return "Public Domain Mark", url
    return None


def a_lista(v) -> list[str]:
    if v is None:
        return []
    return [str(x) for x in v] if isinstance(v, list) else [str(v)]


def limpiar(v) -> str:
    t = re.sub(r"<[^>]+>", " ", " ".join(a_lista(v)))
    return re.sub(r"\s+", " ", html.unescape(t)).strip()


def derechos_de_terceros(doc: dict) -> bool:
    t = (limpiar(doc.get("title")) + " " + limpiar(doc.get("description"))).lower()
    return any(p in t for p in PROHIBIDAS) or bool(_RE_TERCEROS.search(t))


def slug(i: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9-]", "-", i.lower())).strip("-")


def anio(doc: dict) -> int | None:
    for k in ("year", "date"):
        m = re.search(r"\b(1[89]\d\d|20[0-2]\d)\b", limpiar(doc.get(k)))
        if m:
            return int(m.group(1))
    return None


def recortar(t: str, n: int = 600) -> str:
    if len(t) <= n:
        return t
    return t[: n - 1].rsplit(" ", 1)[0].rstrip(",;:. ") + "…"


# --- Limpieza de texto administrativo (FedFlix pega ficha de catálogo delante y detrás de la sinopsis) ---
# Reglas, sin IA, basadas en los patrones reales de datos/cine.json. Las descripciones de FedFlix siguen casi siempre
#   «<organismo> <serie/ID> <TÍTULO> <procedencia/permisos> <sinopsis> <crédito de copia / código>»
# (ARC/Local Identifier del Archivo Nacional, «Video VH-23», «PIN 20008», «TF 0800000», «gov.ntis.…», etc.).
_ID_FICHA = (r"ARC Identifier|Local Identifier|\b(?:Video|Product|Publication|PIN|TF|NFES|EPA|FWS|NJC|ICN|NTIS)\s+#?[A-Z]*-?\d"
             r"|gov\.ntis\.|\b[a-z]+\.gov\b")
_ENTIDAD = (r"\b(?:Department|Dept\.|Administration|Service|Library|Films?|Newsreel|Institute|University|Agency|Council|"
            r"Commission|Survey|Center|Centre|Corps|Clearinghouse|Federation|Board|Archives|Bureau|Foundation|Senator|"
            r"Extension|Inc\.?|Office|Control)\b")
_RE_ID_FICHA = re.compile(_ID_FICHA)
_RE_ENTIDAD = re.compile(_ENTIDAD)
_RE_FIN_DE_FRASE = re.compile(r"[a-z]{3}[.!?] [A-Z]")
_ABREVIATURAS = {"Col", "Gen", "Lt", "Dr", "Mr", "Mrs", "Ms", "St", "Pres", "Sen", "Rep", "Jr", "Sr", "Capt", "Cmdr", "Sgt"}
_PALABRAS_VACIAS = {"of", "and", "the", "for", "on", "in", "de", "to", "-", "&", "–"}


def _solo_titulo_caso(s: str) -> bool:
    """«Centers for Disease Control»: puras palabras con mayúscula inicial (y conectores), sin frases."""
    pal = s.split()
    return 1 <= len(pal) <= 14 and all(p[:1].isupper() or p[:1].isdigit() or p.lower() in _PALABRAS_VACIAS for p in pal)


def _es_encabezado(prefijo: str) -> bool:
    """¿Lo que precede al título es encabezado de catálogo? Un ID/serie basta; si no, debe verse como nombre de
    organismo (palabras en mayúscula inicial o con un término institucional) y sin frases: así
    «Explica el Department of X. El título…» no se recorta."""
    ids = list(_RE_ID_FICHA.finditer(prefijo))
    if ids:  # el título va pegado al último identificador; si está lejos, es una mención dentro de la sinopsis
        return len(prefijo) - ids[-1].start() <= 60
    if prefijo.startswith("Produced by"):
        return len(prefijo) <= 140
    if not prefijo[:1].isupper() or _RE_FIN_DE_FRASE.search(prefijo) or len(prefijo) > 100:
        return False
    # el encabezado termina en nombre propio o punto; «Universal Newsreel covers the» es una frase de la sinopsis
    if not (prefijo[-1:] == "." or prefijo.split()[-1][:1].isupper() or prefijo.split()[-1][:1].isdigit()):
        return False
    return bool(_RE_ENTIDAD.search(prefijo))


_RE_ARC = re.compile(r"ARC Identifier\s+\d+(?:\s*/\s*Local Identifier\s+[\w.\-]+)?\.?|Local Identifier\s+[\w.\-]+\.?")
_RE_ARC_FINAL = re.compile(r"[\s\-–]*ARC\s+\d+\s*/\s*LI\s+[\w.\-]+\s*$")
# «Department of X. Agency Y. (09/18/1947 - 02/28/1964)»: cadena de organismos que termina en fechas o en un año
_FECHA = r"(?:\d{1,2}/\d{1,2}/)?\d{4}"
_ORG = r"(?:U\.S\.\s+)?[A-Z][^.()]{2,80}\.\s+"
_RE_CADENA_ORG = re.compile(rf"(?:{_ORG}){{1,6}}\(\s*{_FECHA}(?:\s*-\s*(?:{_FECHA})?)?\s*\)\.?")
_RE_DVD_NOMBRE = re.compile(r"[-–]?\s*\bDVD\s+[Cc]opied\s+by\s+(?:[A-Z][\w.]*\s){0,5}[A-Z][\w.]*\.")
_RE_DVD_ETIQUETA = re.compile(r"\bDVD\s+[Cc]opied\s+by\s+(?=The\b)")
_RE_FINANCIA = re.compile(r"(?:Preserving Alaska's Bounty\.\s*)?Supported by .*?\(\$[\d,]+\)\.\s*")
_RE_PERMISOS = re.compile(
    r"(?:Visit [^.]*? at\s+)?(?:https?://|www\.)\S+|"
    r"(?:Video furnished by [^.]*\.\s*)?-?\s*Noncommercial [Uu]se [Oo]nly\.?(?:\s*-\s*Published with Permission\s*-?)?|"
    r"For noncommercial use only\.\s*Posted with the permission of [^.(]*(?:\(\s*(?:https?://|www\.)\S*?\)|\(\s*\))?\.?|"
    r"Uploaded with permission\.?|Published with Permission\s*-?|"
    r"Provided by the [^.]*\.|Reproduced with permission of [^.]*\.|"
    r"Permission is granted to duplicate this tape[^.]*\.")
_RE_PROCEDENCIA = re.compile(
    r"From the Pare Lorentz Center at the Franklin D\. Roosevelt Presidential Library and Museum\.|"
    r"Public Domain Footage(?: from archive\.org,?)?|From (?:the )?(?:IMDB|Wikipedia)\b[.:]?|"
    r"\b(?:Castle Films|Universal)\s+(?:News Parade|Newsreel|out-take)\b(?:,?\s*(?:no date|1[89]\d\d))?(?:\s+\d{1,2}:\d{2})?(?:\s+\d+\s*x\s*\d+)?(?!\s+[a-z])|"
    r"\bNews Parade(?:\s+1[89]\d\d)?(?:\s+Castle Films)?(?!\s+[a-z])")
# código de archivo (NLR/MP/CR/FDR…), ficha técnica de la copia («14 mins. (340 ft), silent, color, 16mm») y varios IDs
_RE_CODIGOS = re.compile(
    # «NLR 201 30-4», «NLR 201-2594 -228»: el número de rollo de la Biblioteca FDR a veces viene partido con espacios
    r"\b(?:NLR|NRL)\s?\d+(?:\s*-\s*\d+|\s(?!1[89]\d\d\b|20\d\d\b)\d{1,3}(?:-\d+)+|,\d+)*(?:[\d:\-.,()A-Za-z]*\d\)?)?|\bCR No\.?\s?\d[\d:\-.,()A-Za-z]*\d\)?|"
    r"\b(?:CR|MP)\s?\d+[:\-][\d:\-.,()A-Za-z]*\d\)?|\bFDR\d[\w\-]*|\bNTIS\s+[A-Z]+\d\w*|"
    r"\bICN\s*#?\d+(?:\s*-\s*[A-Z][a-z]+ \d{4})?|\b\d{4}-\w+-MTDC\b|\(\s*NCJ\s*\d+\s*\)|\bNCJ\s*\d+")
_RE_FICHA_TECNICA = re.compile(
    r"\b\d+(?:\s1/2)?\s*mins?\.(?:\s*\d+\s*sec\.)?\s*\(\s*\d+\s*ft[^)]*\)"
    r"(?:,\s*(?:silent|sound|composite|color|titles|b\s*(?:&|and)\s*w|\d+\s*mm))+")
# Biblioteca FDR: créditos de copia al final («Archival footage from the FDR Presidential Library Public Domain.»,
# «Donated by …», «Received from NARS», «Source unknown», «From President Roosevelt's collection.»)
_RE_FDR_COLA = re.compile(
    r"\s*Archival footage from the FDR Presidential Library\b(?:\s+(?:Franklin D\.? Roosevelt|[Pp]ublic [Dd]omain))*\.?\s*$")
_RE_FDR_DONADO = re.compile(r"\s*\bDonated by [^.]*\.?\s*$")
_RE_FDR_SUELTOS = re.compile(r"\bReceived from NARS\b\s*\.?|\bSource unknown\b|\bFrom President Roosevelt's collection\.|"
                             r"^with sound\b|\bb\s*(?:&|and)\s*w(?:,\s*(?:titles|silent|sound|composite))*,\s*\d+\s*mm\b")
# Wikipedia e IMDB pierden la letra capital: «he Plow That…», «his short…». Una sinopsis nunca empieza en minúscula.
_RE_CAPITAL_PERDIDA = re.compile(r"^(?:he (?=[A-Z])|his (?=[a-z]))")
_RE_PIN = re.compile(r"[-–]?\s*\b(?:DOD\s+)?PIN\s+\d+\b\s*[-–]?")
_RE_ENCABEZADO_DOD = re.compile(r"^(?:Department of Defense)\b\s*[-–]?\s*(?:DIMOC\s*)?(?:[-–]\s*)?(?:Description:\s*)?")
_RE_SERIE_INICIAL = re.compile(r"^(?:Video|Product|Publication|PIN|TF|NFES|EPA|FWS|NJC|DVD)\s+#?[A-Z0-9][\w-]*(?:\s|$)")
_RE_ORG_INICIAL = re.compile(r"^((?:U\.S\.\s+)?[A-Z][^.]{2,70}?)(?:\.|\s+-)\s+(?=\S)")
_RE_GENERICO_INICIAL = re.compile(r"^\(?Part \d+(?: of \d+)?\)?(?=\s)(?!\s+[a-z])|^\d+ Reels?\.|^[\s\-–.,;:/*]+")


_RE_SIGUE_SINOPSIS = re.compile(r"\s*(?:\(\s*(?:1[89]\d\d|20\d\d)\s*\)|(?:is|was|are|were|has|had)\b)")


_RE_ANIO_INICIAL = re.compile(r"^(?:1[89]\d\d|20[0-2]\d)\b(?=\s+\S)(?!\s+(?:was|is|were|had|has|saw|marked)\b)")


def _norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def _sobrante(t: str, anio: bool = False) -> str:
    """Quita separadores, años y «Part N» sueltos que quedan al borde después de cortar (repite hasta estabilizar)."""
    t = _norm(t)
    while True:
        n = _RE_GENERICO_INICIAL.sub("", t).lstrip()
        if anio:  # un año suelto al inicio solo es residuo cuando ya se cortó un encabezado administrativo
            n = _RE_ANIO_INICIAL.sub("", n).lstrip()
        n = _RE_SERIE_INICIAL.sub("", n).lstrip()
        if n == t:
            break
        t = n
    return re.sub(r"[\s\-–]+$", "", t)


def _variantes_titulo(tit: str, fdr: bool = False) -> list[str]:
    """El título tal cual y sin su sufijo de parte («… - Part 1 of 4», «… (Part 3)», «… - 1»): el catálogo lo pone sin
    parte. Con fdr=True suma la versión sin el «FDR» que la Biblioteca FDR antepone al título del rollo."""
    sin_parte = re.sub(r"\s*[-–(,:]*\s*Part\s+\d+.*$", "", tit, flags=re.I).strip()
    sin_parte = re.sub(r"\s+[-–]\s*\d+$", "", sin_parte)  # «FDR Inaugural, 1933 - 1»
    sin_fdr = re.sub(r"^FDR:?\s+[-–]?\s*", "", sin_parte)  # la Biblioteca FDR antepone «FDR» al título del rollo
    return list(dict.fromkeys(v for v in (tit, sin_parte, sin_fdr if fdr else "") if v))


def limpiar_descripcion(desc: str, titulo: str = "") -> str:
    """Deja solo la sinopsis narrativa de una película de FedFlix.

    Orden: (1) corta el encabezado de catálogo que precede al título repetido; (2) quita identificadores ARC/PIN/códigos,
    cadenas de organismos con fechas, «DVD copied by», permisos, procedencia, financiamiento y URL; (3) limpia bordes
    y un posible nombre de organismo suelto al inicio. Es idempotente y no toca descripciones sin marcas administrativas.

    Respaldo: si lo que queda tiene menos de 30 caracteres, 20 letras o 3 palabras (solo había ficha administrativa),
    se devuelve el título (nunca el texto administrativo ni una cadena vacía). Sin título, la original recortada a 200.
    """
    original = _norm(desc or "")
    fdr = "FDR Presidential Library" in original  # las reglas de la Biblioteca FDR solo corren en sus fichas
    t = original
    tit = _norm(titulo or "")
    hubo_encabezado = False
    # 1) encabezado «<organismo> <serie/ID> <TÍTULO> <sinopsis>». Solo se corta si el título aparece pronto y lo que lo
    #    precede parece encabezado (así una sinopsis que menciona el título no se recorta).
    for _ in range(3):  # el catálogo a veces repite el título; se repite el corte hasta que no haya encabezado
        cortado = False
        for cand in _variantes_titulo(tit) if tit else []:
            m = re.search(re.escape(cand), t[:320], flags=re.I)
            sigue = t[m.end(): m.end() + 40] if m else ""
            # el título puede ir primero y luego el código de catálogo («Handtools… - Part 1 0823-2D01-MTDC 1998 …»)
            # título seguido de «(1936)» o «is/was…»: es una oración de la sinopsis, no un encabezado
            if m and not _RE_SIGUE_SINOPSIS.match(sigue) and ((m.start() > 0 and _es_encabezado(t[: m.start()])) or
                      (m.start() == 0 and (_RE_ID_FICHA.search(sigue) or _RE_CODIGOS.search(sigue)))):
                t = t[m.end():].lstrip()
                hubo_encabezado = cortado = True
                break
        if not cortado:
            break
    # 2) etiquetas y bloques administrativos
    antes = t
    t = _RE_ARC.sub(" ", t)
    t = _RE_ARC_FINAL.sub(" ", t)
    t = _RE_CADENA_ORG.sub(" ", t[:400]) + t[400:]
    t = _RE_FINANCIA.sub(" ", t)
    t = _RE_FICHA_TECNICA.sub(" ", t)
    t = _RE_CODIGOS.sub(" ", t)
    t = _RE_PROCEDENCIA.sub(" ", t)
    t = _RE_PERMISOS.sub(" ", t)
    t = _RE_DVD_NOMBRE.sub(" ", t)
    t = _RE_DVD_ETIQUETA.sub(" ", t)
    t = _RE_ENCABEZADO_DOD.sub(" ", _norm(t))
    t = _RE_PIN.sub(" ", t)
    if fdr:
        for _ in range(2):  # «Donated by …» queda al final solo después de quitar el crédito de la Biblioteca FDR
            t = _RE_FDR_DONADO.sub("", _RE_FDR_COLA.sub("", _norm(t)))
        t = _RE_FDR_SUELTOS.sub(" ", _norm(t))
    hubo_encabezado = hubo_encabezado or _norm(t) != _norm(antes)
    t = _sobrante(t, hubo_encabezado)
    # 3) nombre de organismo suelto al inicio («Missoula Technology Development Center.», «Office for Victims of Crime -»)
    m = _RE_ORG_INICIAL.match(t)
    if (m and len(t) - m.end() > 20 and _solo_titulo_caso(m.group(1)) and (hubo_encabezado or _RE_ENTIDAD.search(m.group(1)))
            and len(m.group(1).split()[-1]) > 2 and m.group(1).split()[-1].rstrip(".") not in _ABREVIATURAS):
        t = _sobrante(t[m.end():], hubo_encabezado)
    # 4) el catálogo repite el título justo antes de la sinopsis («Eleanor Roosevelt in Morocco Eleanor Roosevelt
    #    attends…»). Solo en fichas FDR, si el título salía dos veces o más en el original y lo que sigue empieza con
    #    mayúscula y no es «Jr.»/«Sr.»: «The new generation fire shelter offers…» ya es la sinopsis
    if fdr and hubo_encabezado:
        for cand in _variantes_titulo(tit, fdr) if tit else []:
            sig = t[len(cand):]
            if (len(cand) >= 8 and t[:len(cand)].lower() == cand.lower() and re.match(r"\s+[A-Z]", sig)
                    and not re.match(r"\s+[JS]r\.", sig) and original.lower().count(cand.lower()) >= 2):
                t = _sobrante(sig, True)
                break
    if hubo_encabezado:  # la capital perdida viene pegada a «From the Wikipedia.»/«From IMDB:», que es encabezado
        t = _RE_CAPITAL_PERDIDA.sub(lambda m: "The " if m.group(0) == "he " else "This ", t)
    t = re.sub(r"\s+([.,;:])", r"\1", t)
    t = re.sub(r"^(?:Description:\s*)", "", t)
    t = re.sub(r"(?<=\.)\s*\.$", "", t)
    if len(t) < 30 or len(re.findall(r"[A-Za-z]", t)) < 20 or len(t.split()) < 3:
        return tit or original[:200]
    return t


def ficha(doc: dict, lic: tuple[str, str]) -> dict:
    ia = doc["identifier"]
    temas = []
    for s in a_lista(doc.get("subject")):
        for p in s.split(";"):
            p = limpiar(p)
            if p and p.lower() not in RUIDO and p.lower() not in {t.lower() for t in temas}:
                temas.append(p)
    return {
        "id": slug(ia), "ia_id": ia, "titulo": limpiar(doc.get("title")), "anio": anio(doc),
        "descripcion": recortar(limpiar_descripcion(limpiar(doc.get("description")), limpiar(doc.get("title")))), "duracion": limpiar(doc.get("runtime")),
        "temas": temas[:6], "licencia": lic[0], "licencia_url": lic[1],
        "url_original": f"https://archive.org/details/{ia}", "miniatura": f"https://archive.org/services/img/{ia}",
        "fuente": "FedFlix (Internet Archive)",
    }


def seleccionar(fichas: list[dict], n: int) -> list[dict]:
    """Variedad: reparte por década y tema; dentro de cada reparto gana la más vista (el orden de entrada)."""
    if len(fichas) <= n:
        return fichas
    elegidas: list[dict] = []
    usados: set[str] = set()
    por_dec: dict[int, list[dict]] = defaultdict(list)
    for f in fichas:
        por_dec[(f["anio"] or 0) // 10 * 10].append(f)
    temas_vistos: Counter = Counter()
    tope_tema = max(6, n // 12)
    # rondas: una por década por vuelta, saltando temas ya saturados
    while len(elegidas) < n and any(por_dec.values()):
        for dec in sorted(por_dec):
            cola = por_dec[dec]
            while cola:
                f = cola.pop(0)
                if f["id"] in usados:
                    continue
                if f["temas"] and all(temas_vistos[t.lower()] >= tope_tema for t in f["temas"][:2]):
                    continue
                elegidas.append(f)
                usados.add(f["id"])
                for t in f["temas"][:2]:
                    temas_vistos[t.lower()] += 1
                break
            if len(elegidas) >= n:
                break
    return elegidas


def traer(paginas: int) -> list[dict]:
    docs = []
    for p in range(1, paginas + 1):
        r = requests.get(API, headers=UA, timeout=60, params={
            "q": "collection:FedFlix AND mediatype:movies", "fl[]": CAMPOS, "rows": 500, "page": p,
            "sort[]": "downloads desc", "output": "json"})
        r.raise_for_status()
        lote = r.json()["response"]["docs"]
        docs += lote
        print(f"  página {p}: {len(lote)} registros", file=sys.stderr)
        if len(lote) < 500:
            break
        time.sleep(1.5)
    return docs


def recuperar_originales(fichas: list[dict]) -> tuple[dict, list[str]]:
    """Baja de archive.org/metadata/<id> la descripción original (misma normalización que al bajar la búsqueda)."""
    ua = {"User-Agent": "AgentFieldTrip-museum/1.0"}
    originales: dict[str, str] = {}
    fallidos: list[str] = []
    for f in fichas:
        try:
            r = requests.get(f"https://archive.org/metadata/{f['ia_id']}", headers=ua, timeout=60)
            r.raise_for_status()
            originales[f["id"]] = limpiar(r.json().get("metadata", {}).get("description"))
        except Exception as e:  # noqa: BLE001 - se reporta y se deja la ficha como está
            fallidos.append(f"{f['id']} ({type(e).__name__})")
        time.sleep(0.5)
    return originales, fallidos


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=240)
    ap.add_argument("--paginas", type=int, default=8, help="páginas de 500, de las más vistas hacia abajo")
    ap.add_argument("--solo-limpiar", action="store_true",
                    help="sin red: aplica la limpieza de descripciones a datos/cine.json ya guardado (no cambia qué películas entran)")
    ap.add_argument("--recuperar-originales", action="store_true",
                    help="red: baja la descripción original de cada película de datos/cine.json a datos/cine.original.json")
    a = ap.parse_args()
    if a.recuperar_originales:
        guardadas = json.loads((AQUI / "datos" / "cine.json").read_text(encoding="utf-8"))
        previas = json.loads(ORIGINALES.read_text(encoding="utf-8")) if ORIGINALES.exists() else {}
        pendientes = [f for f in guardadas if f["id"] not in previas]
        nuevas, fallidos = recuperar_originales(pendientes)
        previas.update(nuevas)
        ORIGINALES.write_text(json.dumps(previas, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"originales {len(previas)} · nuevos {len(nuevas)} · fallidos {len(fallidos)}: {fallidos}")
        return
    if a.solo_limpiar:
        guardadas = json.loads((AQUI / "datos" / "cine.json").read_text(encoding="utf-8"))
        if not ORIGINALES.exists():
            sys.exit("falta datos/cine.original.json: corre primero --recuperar-originales")
        originales = json.loads(ORIGINALES.read_text(encoding="utf-8"))
        cambiadas = 0
        descartadas = []
        conservadas = []
        for f in guardadas:
            orig = originales.get(f["id"])
            if orig is None:  # sin original no se toca (la ficha ya limpiada no se vuelve a limpiar)
                conservadas.append(f)
                continue
            frase = _RE_TERCEROS.search((f["titulo"] + " " + orig).lower())
            if derechos_de_terceros({"title": f["titulo"], "description": orig}):
                descartadas.append((f["id"], frase.group(0) if frase else "prohibida"))
                continue
            nueva = recortar(limpiar_descripcion(orig, f["titulo"]))
            cambiadas += nueva != f["descripcion"]
            f["descripcion"] = nueva
            conservadas.append(f)
        for i, fr in descartadas:
            print(f"  descartada {i}: «{fr}»")
        guardadas = conservadas
        salida = json.dumps(guardadas, ensure_ascii=False, indent=1)
        (AQUI / "datos" / "cine.json").write_text(salida, encoding="utf-8")
        print(f"películas {len(guardadas)} · descartadas por permiso/no comercial {len(descartadas)} · descripciones cambiadas {cambiadas}")
        return
    docs = traer(a.paginas)
    sin_licencia = terceros = 0
    buenas = []
    for d in docs:
        lic = licencia(d.get("licenseurl", ""))
        if not lic:
            sin_licencia += 1
            continue
        if derechos_de_terceros(d):
            terceros += 1
            continue
        f = ficha(d, lic)
        if not f["titulo"] or not f["descripcion"] or not f["anio"]:
            continue
        buenas.append(f)
    sel = seleccionar(buenas, a.n)
    sel.sort(key=lambda f: (f["anio"] or 9999, f["titulo"]))
    # el original va aparte (nunca se publica) para poder re-limpiar sin volver a la red
    orig_por_ia = {d["identifier"]: limpiar(d.get("description")) for d in docs}
    ORIGINALES.write_text(json.dumps({f["id"]: orig_por_ia[f["ia_id"]] for f in sel}, ensure_ascii=False, indent=1), encoding="utf-8")
    (AQUI / "datos").mkdir(exist_ok=True)
    salida = json.dumps(sel, ensure_ascii=False, indent=1)
    (AQUI / "datos" / "cine.json").write_text(salida, encoding="utf-8")
    print(f"revisadas {len(docs)} · descartadas por licencia {sin_licencia} · descartadas por derechos de terceros {terceros} "
          f"· elegibles {len(buenas)} · quedaron {len(sel)}")
    print("décadas:", dict(sorted(Counter((f['anio'] or 0) // 10 * 10 for f in sel).items())))


if __name__ == "__main__":
    main()
