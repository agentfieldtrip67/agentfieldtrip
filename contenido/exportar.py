"""Exporta el contenido generado al formato que leen la web y el Worker.

Salida:
  export/salas.json            índice con calendario (abre/cierra) y cartel
  export/salas/<id>.json       sala completa
  export/piezas/<id>.json      pieza completa (ficha + capa, SIN las respuestas de los retos)
  export/respuestas.json       respuestas de los retos (solo para el Worker, nunca público)
  ../public/carteles/<id>.webp carteles reducidos
  ../public/rooms/<id>.json, ../public/pieces/<id>.json, ../public/data/salas.json   gemelos JSON públicos

Rotación: 12 salas abiertas; cada lunes cierran 3 y abren 3 (cada sala queda 4 semanas). Las primeras 12 cierran
escalonadas. Orden de salas: se intercalan los tipos para que cada semana haya variedad.

Uso:  .venv\\Scripts\\python.exe exportar.py [--inicio 2026-11-09]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from PIL import Image

AQUI = Path(__file__).resolve().parent
D = AQUI / "datos"
EXP = AQUI / "export"
PUB = AQUI.parent / "public"
ABIERTAS, CAMBIO, SEMANAS = 12, 3, 4
# Temporada 2 (curar_nemotron.py): calendario propio, en paralelo a la 1. Abre una sala cada lunes desde esta fecha y
# cada una queda SEMANAS semanas. Fecha fija (no la del día en que se exporta) para que exportar dos veces dé lo mismo.
TEMPORADA2_INICIO = date(2026, 11, 9)


def leer_respuestas_en() -> dict[str, list[str]]:
    """Respuestas de los retos en inglés (datos/respuestas_en.json, de traducir_respuestas.py). Sin el archivo: {}."""
    p = D / "respuestas_en.json"
    if not p.exists():
        return {}
    datos = json.loads(p.read_text(encoding="utf-8"))
    return {k: [str(x) for x in v if isinstance(x, str) and "/" not in x] for k, v in datos.items() if isinstance(v, list)}


def con_ingles(clave: str, resp_en: dict[str, list[str]]) -> str:
    """Suma a la clave en español sus respuestas en inglés como alternativas « / » (sin repetir)."""
    # Se compara contra alternativas completas, no subcadenas: «blue» sí se suma a «azul oscuro / dark blue».
    ya = {a.strip().lower() for a in clave.split("/")}
    extra = []
    for e in resp_en.get(clave, []):
        if e.strip().lower() not in ya:
            ya.add(e.strip().lower())
            extra.append(e.strip())
    return " / ".join([clave, *extra]) if extra else clave


def jsonl(nombre: str) -> list[dict]:
    p = D / nombre
    if not p.exists():
        return []
    out = []
    for l in p.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(l))
        except ValueError:
            pass
    return out


def ultimo_por_id(filas: list[dict]) -> dict[str, dict]:
    """Si una pieza tiene dos versiones (reintento o rescate), gana la primera completa."""
    out: dict[str, dict] = {}
    for f in filas:
        out.setdefault(f["id"], f)
    return out


LICENCIAS_LIBRES = {"cc0-1.0", "cc0", "public domain", "dominio público (nasa)", "public domain mark"}


def licencia_libre(lic) -> bool:
    """Dominio público, CC0 u obra del gobierno de EE. UU. Cualquier otra (CC BY, BY-SA, NC, ND) queda fuera."""
    return isinstance(lic, str) and lic.strip().lower() in LICENCIAS_LIBRES


TERCEROS = re.compile(r"\b(esa|european space agency|jaxa|japan aerospace|csa|canadian space agency|eso|european southern observatory|roscosmos|getty|reuters|ap photo|associated press|afp|dlr|cnes|isro)\b")


def de_terceros(p: dict) -> bool:
    """Piezas acreditadas a terceros que no son obra del gobierno de EUA (ESA/Hubble es CC BY 4.0, JAXA…)."""
    texto = " ".join(str(p.get(k) or "") for k in ("titulo", "autor", "credito", "descripcion_fuente", "departamento"))
    return bool(TERCEROS.search(re.sub(r"[^\w]+", " ", texto.lower())))


def slug(id_: str) -> str:
    """IDs seguros para URL y archivos: minúsculas, números y guiones."""
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9-]", "-", id_.lower())).strip("-")


IDS_EN = AQUI / "ids_en.json"


# Letras que NFKD no descompone y que sin esto se perderían («Łowicz» → «owicz»).
SIN_DESCOMPONER = str.maketrans({"ł": "l", "ø": "o", "đ": "d", "ß": "ss", "æ": "ae", "œ": "oe", "þ": "th", "ı": "i"})


def slug_ingles(titulo_en: str, tope: int = 60) -> str:
    """Dirección en inglés a partir del título: sin subtítulo (lo que va tras «:» o «—»), sin acentos y corta."""
    t = titulo_en.strip()
    t = t.replace(" / ", " ")  # «Platinum / palladium print» = «A o B»: van los dos nombres (si cabe; si no, se corta)
    corto = re.split(r"\s*[:—–]\s*", t)[0]
    if len(corto.split()) >= 2:
        t = corto
    t = t.lower().replace("&", " and ").translate(SIN_DESCOMPONER)
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    s = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", re.sub(r"['’]", "", t))).strip("-")
    if len(s) > tope:
        s = s[:tope].rsplit("-", 1)[0]
    return s


class IdsEnIngles:
    """Ids públicos en inglés de salas y estilos (decisión de Jossafat, 5-nov: se promociona en inglés).

    `ids_en.json` guarda {"rooms": {id_viejo: id_ingles}, "styles": {...}} y está en git: un id que ya salió no cambia
    aunque se corrija el título. Los ids nuevos se calculan del título en inglés y se agregan al archivo. El Worker lo
    lee para mandar con 301 las direcciones viejas a las nuevas.
    """

    def __init__(self) -> None:
        self.mapa = json.loads(IDS_EN.read_text(encoding="utf-8")) if IDS_EN.exists() else {"rooms": {}, "styles": {}}
        self.cambio = False

    def de(self, tipo: str, viejo: str, titulo_en: str) -> str:
        m = self.mapa.setdefault(tipo, {})
        if viejo in m:
            return m[viejo]
        base = slug_ingles(titulo_en) or viejo
        # Ni un id nuevo repetido ni uno que ya sea id viejo de otra cosa: ese id viejo manda con 301 a otro lado.
        usados = set(m.values()) | set(m)
        nuevo, n = base, 2
        while nuevo in usados:
            nuevo, n = f"{base}-{n}", n + 1
        m[viejo] = nuevo
        self.cambio = True
        return nuevo

    def guardar(self) -> None:
        if self.cambio:
            for tipo in self.mapa:
                self.mapa[tipo] = dict(sorted(self.mapa[tipo].items()))
            IDS_EN.write_text(json.dumps(self.mapa, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
            print(f"ids_en.json actualizado: {sum(len(v) for v in self.mapa.values())} ids (súbelo a git)")


def texto(v) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()


# La técnica y la licencia vienen tal cual de la fuente: casi todas ya están en inglés (Cleveland) o son un código
# (CC0-1.0). Solo las de NASA las escribimos nosotros en español; aquí sale su inglés para la vista en inglés.
TECNICAS_EN = {"Fotografía / imagen científica": "Photograph / scientific image"}
LICENCIAS_EN = {"Dominio público (NASA)": "Public domain (NASA)"}


def tecnica_en(t: str) -> str:
    return TECNICAS_EN.get(t, t)


def licencia_en(lic: str) -> str:
    return LICENCIAS_EN.get(lic, lic)


def lista(v) -> list[str]:
    return [texto(x) for x in (v or []) if texto(x)] if isinstance(v, list) else []


def colores(v) -> list[str]:
    return [c for c in lista(v) if re.fullmatch(r"#[0-9a-fA-F]{6}", c)][:6]


CORRECCIONES = AQUI / "correcciones.json"


def leer_correcciones() -> dict:
    """Textos corregidos a mano (van en git; datos/ no). Ver correcciones.json."""
    return json.loads(CORRECCIONES.read_text(encoding="utf-8")) if CORRECCIONES.exists() else {}


def aplicar_correccion(obj: dict, c: dict, donde: str) -> None:
    """Cambia un texto ya armado. Falla si el texto de hoy no es el que se quiso corregir: así una corrección
    no pisa en silencio un texto que alguien ya regeneró o arregló de otra forma."""
    try:
        ruta, antes, despues = c["ruta"], c["antes"], c["despues"]
        padre = obj
        for paso in ruta[:-1]:
            padre = padre[paso]
        actual = padre[ruta[-1]]
    except (KeyError, IndexError, TypeError) as e:
        raise SystemExit(f"correcciones.json: {donde} {c.get('ruta')} no existe o le falta un campo ({e!r}). Revisa la corrección.")
    if actual == despues:
        return
    if actual != antes:
        raise SystemExit(f"correcciones.json: {donde} {ruta} ya no dice lo que se quería corregir. Revisa la corrección.")
    padre[ruta[-1]] = despues


def corregir_premisas(salas_crudas: list[dict], correcciones: dict) -> None:
    """Premisas en inglés por id de tema, con la misma protección de «antes». Se aplican después de
    datos/temas_corregidos.json, así que «antes» es lo que quedó tras esa corrección."""
    pedidas = correcciones.get("premisas_en", {})
    usadas = set()
    for s in salas_crudas:
        tema = s.get("tema") or {}
        c = pedidas.get(tema.get("id"))
        if c:
            aplicar_correccion(tema, {"ruta": ["premisa_en"], **c}, f"tema {tema.get('id')}")
            usadas.add(tema.get("id"))
    if set(pedidas) - usadas:
        raise SystemExit(f"correcciones.json: temas que ya no existen: {sorted(set(pedidas) - usadas)}")


def probar_correcciones_de_piezas(por_pieza: dict[str, list[dict]], armar) -> None:
    """Ensayo en seco ANTES de borrar lo generado: cada corrección se aplica sobre una copia de la pieza armada."""
    for sid, cs in por_pieza.items():
        pieza = armar(sid)
        if pieza is None:
            raise SystemExit(f"correcciones.json: la pieza {sid} ya no se exporta. Revisa la corrección.")
        for c in cs:
            aplicar_correccion(pieza, c, sid)


def lado(f: dict, idioma: str) -> dict:
    l = f.get(idioma) or {}
    return {"titulo": texto(l.get("titulo_museo")), "se_ve": texto(l.get("lo_que_se_ve")), "contexto": texto(l.get("contexto")),
            "como_mirarla": texto(l.get("como_mirarla")), "dato_curioso": texto(l.get("dato_curioso")),
            "preguntas": lista(l.get("preguntas"))[:5]}


def _norm(v) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", str(v or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", s)).strip()


def capa_publica(c: dict | None) -> tuple[dict | None, list[str]]:
    if not c:
        return None, []
    voces = []
    for v in c.get("voces") or []:
        if isinstance(v, dict) and texto(v.get("en")) and texto(v.get("es")):
            voces.append({"guia": texto(v.get("guia")), "en": texto(v.get("en")), "es": texto(v.get("es"))})
    retos, resp = [], []
    for r in c.get("retos") or []:
        if not isinstance(r, dict) or not texto(r.get("respuesta")):
            continue
        resp_n = _norm(r.get("respuesta"))
        pistas = _norm(r.get("pista_en")) + " " + _norm(r.get("pista_es"))
        if len(resp_n) >= 3 and re.search(r"\b" + re.escape(resp_n) + r"\b", pistas):
            continue  # la pista revela la respuesta: el reto no sirve
        retos.append({"pregunta": {"en": texto(r.get("pregunta_en")), "es": texto(r.get("pregunta_es"))},
                      "pista": {"en": texto(r.get("pista_en")), "es": texto(r.get("pista_es"))}})
        resp.append(texto(r.get("respuesta")))
    return {"voces": voces[:3], "retos": retos[:3], "conexiones": lista(c.get("conexiones"))[:8]}, resp[:3]


NUM_PALABRA = {"uno": "1", "una": "1", "dos": "2", "tres": "3", "cuatro": "4", "cinco": "5", "seis": "6", "siete": "7", "ocho": "8",
               "nueve": "9", "diez": "10", "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6",
               "seven": "7", "eight": "8", "nine": "9", "ten": "10"}
VACIAS = {"the", "and", "con", "del", "las", "los", "una", "uno", "que", "por", "para", "sus", "are", "its"}


def _palabras(v) -> list[str]:
    """Palabras comparables de un texto: sin acentos ni mayúsculas, números en palabra a dígito."""
    s = unicodedata.normalize("NFD", str(v or "").lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return [NUM_PALABRA.get(t, t) for t in re.split(r"[^a-z0-9]+", s) if t]


def _valores(o) -> list[str]:
    """Todos los textos de un JSON anidado (solo valores, no claves)."""
    if isinstance(o, str):
        return [o]
    if isinstance(o, dict):
        return [t for v in o.values() for t in _valores(v)]
    if isinstance(o, list):
        return [t for v in o for t in _valores(v)]
    return []


def tipo_de_reto(respuesta: str, resp_en: dict[str, list[str]], ficha: dict, voces: list) -> str:
    """«lectura» si todas las palabras de la respuesta (en español, en alguna alternativa « / » o en una traducción de
    respuestas_en.json) salen de la ficha (en los dos idiomas) o de las voces; si no, «mirada»: hay que mirar la imagen.
    Medido el 9-nov en 14,410 retos: 96 % lectura y 4 % mirada (570 retos; basta una alternativa aceptada). Una respuesta sin palabras de contenido cuenta como mirada."""
    pajar = set(_palabras(" ".join(_valores(ficha) + _valores(voces))))
    variantes = [v for a in [respuesta, *resp_en.get(respuesta, [])] for v in a.split("/")]
    for v in variantes:
        t = [x for x in _palabras(v) if (len(x) >= 3 or x.isdigit()) and x not in VACIAS]
        if t and all(x in pajar for x in t):
            return "lectura"
    return "mirada"


def marcar_tipos(capa: dict | None, respuestas: list[str], resp_en: dict[str, list[str]], ficha: dict) -> None:
    """Pone `tipo` a cada reto de la capa. La respuesta se usa solo para decidirlo y nunca se escribe."""
    if not capa:
        return
    for r, resp in zip(capa.get("retos") or [], respuestas):
        r["tipo"] = tipo_de_reto(resp, resp_en, ficha, capa.get("voces") or [])


def orden_salas(salas: list[dict]) -> list[dict]:
    """Intercala los tipos dentro de cada temporada. La temporada 2 (curar_nemotron.py) va después de toda la 1 en el
    orden, así agregar salas nuevas nunca mueve el calendario de la 1. Sus fechas salen de su propio calendario
    (fechas_sala), en paralelo: no esperan a que se acabe la temporada 1."""
    out: list[dict] = []
    for temporada in sorted({s.get("temporada", 1) for s in salas}):
        por_tipo: dict[str, list[dict]] = {}
        for s in salas:
            if s.get("temporada", 1) == temporada:
                por_tipo.setdefault(s["tema"].get("tipo", "tematica"), []).append(s)
        tipos = sorted(por_tipo, key=lambda t: -len(por_tipo[t]))
        while any(por_tipo.values()):
            for t in tipos:
                if por_tipo[t]:
                    out.append(por_tipo[t].pop(0))
    return out


def semanas(i: int) -> tuple[int, int]:
    abre = 0 if i < ABIERTAS else (i - ABIERTAS) // CAMBIO + 1
    cierra = i // CAMBIO + 1 if i < ABIERTAS else abre + SEMANAS
    return abre, cierra


def fechas_sala(i: int, k2: int | None, inicio: date) -> tuple[str, str]:
    """Abre y cierra de la sala i del orden. k2 = su lugar dentro de la temporada 2 (None si es de la 1)."""
    if k2 is not None:
        abre = TEMPORADA2_INICIO + timedelta(weeks=k2)
        return abre.isoformat(), (abre + timedelta(weeks=SEMANAS)).isoformat()
    ab, ci = semanas(i)
    return (inicio + timedelta(weeks=ab)).isoformat(), (inicio + timedelta(weeks=ci)).isoformat()


TITULO_MAX = 140


def titulo_o_original(propio: str, p: dict) -> str:
    """El título que escribió el modelo, salvo que venga roto (vacío, de más de 140 caracteres o con marcadores como
    ___PIECE_INTERPRETATION___): entonces el título original de la institución. El 6-nov había 76 fichas así en vivo,
    algunas con párrafos sin relación con la pieza."""
    if propio and len(propio) <= TITULO_MAX and "___" not in propio:
        return propio
    return texto(p.get("titulo")) or propio[:TITULO_MAX]


def cartel(id_: str, publico: str) -> str | None:
    """Cartel de la sala `id_` (id interno), publicado con su id en inglés `publico`."""
    src = D / "carteles" / f"{id_}.png"
    if not src.exists():
        return None
    dst = PUB / "carteles" / f"{publico}.webp"
    # Versión para celular (srcset): la web la pide como <id>-720.webp (un celular de 380 px y densidad 1.75 pide ~665 px).
    chico = PUB / "carteles" / f"{publico}-720.webp"
    if not dst.exists() or not chico.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        im = Image.open(src).convert("RGB")
        im.thumbnail((900, 900))
        im.save(dst, "WEBP", quality=78, method=6)
        im.thumbnail((720, 720))
        im.save(chico, "WEBP", quality=70, method=6)
    return f"/carteles/{publico}.webp"


SITIO = "https://agentfieldtrip.com"


def md_sala(s: dict, piezas_idx: dict) -> str:
    l = [f"# {s['titulo']['en']}", "", f"*{s['premisa']['en']}*", "",
         f"Room {s['orden'] + 1} · open {s['abre']} to {s['cierra']} · {SITIO}/rooms/{s['id']}", "", s["texto"]["en"], "",
         "## For visiting agents", "", s["para_agentes"]["en"], "", "## The route", ""]
    for i, r in enumerate(s["recorrido"], 1):
        p = piezas_idx.get(r["id"], {})
        l += [f"{i}. [{p.get('titulo', {}).get('en', r['id'])}]({SITIO}/pieces/{r['id']}?room={s['id']}) — {r['nota']['en']}"]
    l += ["", f"**Before you leave:** {s['pregunta_final']['en']}", "", f"JSON: {SITIO}/rooms/{s['id']}.json · Guide: {SITIO}/llms.txt", ""]
    return "\n".join(l)


def md_pieza(p: dict) -> str:
    en = p["ficha"]["en"]
    l = [f"# {p['titulo']['en']}", "", " · ".join(x for x in (p["autor"], p["fecha"], p["cultura"]) if x), "",
         *([f"Original title: {p['titulo_original']} (the heading above is the museum's own, written by an AI model)", ""]
           if p.get("titulo_original") and p["titulo_original"] != p["titulo"]["en"] else []),
         f"License: {p.get('licencia_en') or p['licencia']} ({p['licencia_url']}) · Credit: {p['credito']} · Source: {p['url_original']}", "",
         "## What you would see", "", en["se_ve"], "", "## How to look at it", "", en["como_mirarla"], "",
         "## Context", "", en["contexto"], f"(certainty: {p['certeza']}; written by an AI model, {p['escrita_por']}; trust the source)", "",
         "## Curious detail", "", en["dato_curioso"], ""]
    if en["preguntas"]:
        l += ["## Questions", ""] + [f"- {q}" for q in en["preguntas"]] + [""]
    if p.get("capa") and p["capa"].get("retos"):
        l += ["## Challenges (answer via POST /api/v1/pieces/{id}/challenges/{n} or MCP answer_challenge)", ""]
        l += [f"{i}. {r['pregunta']['en']}" for i, r in enumerate(p["capa"]["retos"], 1)] + [""]
    l += [f"JSON: {SITIO}/pieces/{p['id']}.json · Image: {p['imagen_url']}", ""]
    return "\n".join(l)


def md_estilo(e: dict) -> str:
    """Gemelo Markdown de un estilo (inglés primero; el español, al final). Las secciones vacías no se escriben."""
    en, es = e["en"], e["es"]
    l = [f"# {e['nombre']['en']}", "", " · ".join(x for x in (e["categoria"], e["epoca"], e["origen"]) if x), "",
         f"Style: {SITIO}/styles/{e['id']}", ""]
    if e["paleta"]:
        l += [f"Palette: {', '.join(e['paleta'])}", ""]
    secciones = [("Summary", en["resumen"]), ("Visual vocabulary", en["vocabulario_visual"]), ("Composition", en["composicion"]),
                 ("Texture and technique", en["textura_y_tecnica"]), ("Typography", en["tipografia"]),
                 ("Why it is rarely used", en["por_que_poco_usado"]), ("Mistakes when imitating it", en["errores_al_imitarlo"])]
    for titulo, cuerpo in secciones:
        if cuerpo:
            l += [f"## {titulo}", "", cuerpo, ""]
    if en["ideas_hoy"]:
        l += ["## Ideas for today", ""] + [f"- {i}" for i in en["ideas_hoy"]] + [""]
    if e["prompt_en"] or e["palabras_prompt"]:
        l += ["## Prompt words", ""]
        if e["prompt_en"]:
            l += [e["prompt_en"], ""]
        if e["palabras_prompt"]:
            l += [", ".join(e["palabras_prompt"]), ""]
    if e["evitar_en_prompt"]:
        l += ["## Avoid in the prompt", "", ", ".join(e["evitar_en_prompt"]), ""]
    if e["referencias"]:
        l += ["## References", ""] + [f"- {r}" for r in e["referencias"]] + [""]
    if e["nota_cultural"]:
        l += ["## Cultural note", "", e["nota_cultural"], ""]
    if e["ejemplos"]:
        l += ["## Pieces in the museum that look like this", ""] + [f"- {SITIO}/pieces/{i}" for i in e["ejemplos"]] + [""]
    if e["nombre"]["es"] or es["resumen"]:
        l += ["## En español", ""]
        if e["nombre"]["es"]:
            l += [f"**{e['nombre']['es']}**", ""]
        if es["resumen"]:
            l += [es["resumen"], ""]
    l += [f"JSON: {SITIO}/styles/{e['id']}.json · Guide: {SITIO}/llms.txt", ""]
    return "\n".join(l)


def primera_frase(t: str, tope: int = 160) -> str:
    """Primera oración de un texto, recortada a `tope` caracteres."""
    f = re.split(r"(?<=[.!?])\s", " ".join(t.split()), maxsplit=1)[0]
    return f if len(f) <= tope else f[: tope - 1].rstrip() + "…"


def llms_estilos(idx: list[dict]) -> str:
    """public/styles/llms.txt: índice en formato llms.txt de los estilos (un enlace al gemelo Markdown de cada uno)."""
    l = ["# Agent Field Trip styles", "",
         "> An atlas of rarely used visual styles. Each one has a description, prompt words, what to avoid, safe references and museum pieces that look like it.",
         "", "## Styles", ""]
    for e in sorted(idx, key=lambda x: x["nombre"]["en"].lower()):
        l.append(f"- [{e['nombre']['en']}]({SITIO}/styles/{e['id']}.md): {primera_frase(e['resumen']['en'])}")
    l += ["", "## More", "", f"- [All styles (JSON)]({SITIO}/data/estilos.json)", f"- [Site guide for agents]({SITIO}/llms.txt)", ""]
    return "\n".join(l)


# --- Fechas reales de cambio (sitemap lastmod) -------------------------------------------------------------------
# contenido/export/fechas.json NO va a public/: lo lee src/app/sitemap.ts en el build. Por id de pieza y de estilo guarda
# {hash, fecha}: la fecha solo se mueve a hoy (UTC; la PC está en hora del Pacífico) si el JSON exportado cambió.

def hash_item(obj) -> str:
    """Hash estable del JSON exportado de un item (claves ordenadas)."""
    crudo = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()[:16]


def hoy_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def fechas_nuevas(previas: dict | None, hashes: dict, hoy: str, semilla: dict) -> dict:
    """Registro nuevo a partir del anterior. hashes y semilla: {"piezas": {id: ...}, "estilos": {id: ...}}.
    Hash igual conserva la fecha; distinto o item nuevo toma la semilla (solo si no había registro) o, si no, hoy.
    Un item que ya no existe sale del registro."""
    salida: dict = {}
    for tipo in ("piezas", "estilos"):
        antes = ((previas or {}).get(tipo)) or {}
        sembrar = {} if previas else (semilla.get(tipo) or {})
        salida[tipo] = {}
        for id_, h in (hashes.get(tipo) or {}).items():
            viejo = antes.get(id_)
            if viejo and viejo.get("hash") == h:
                fecha = viejo["fecha"]
            else:
                fecha = sembrar.get(id_) or hoy
            salida[tipo][id_] = {"hash": h, "fecha": fecha}
    return salida


def parsear_git_log(salida: str) -> dict[str, str]:
    """Salida de `git log --format=%cs --name-only`: fecha de cada archivo en el commit MÁS reciente que lo tocó."""
    fechas: dict[str, str] = {}
    actual = ""
    for linea in salida.splitlines():
        linea = linea.strip()
        if re.fullmatch(r"\d{4}-\d\d-\d\d", linea):
            actual = linea
        elif linea and actual:
            fechas.setdefault(linea, actual)
    return fechas


def semilla_de_fechas() -> dict:
    """Primera vez (no hay registro): fecha de cada pieza y estilo ya exportados. Primero la del último commit de git que
    tocó su JSON (un solo comando); si git no lo conoce (public/pieces y public/styles están en .gitignore, así que hoy
    casi siempre pasa), la fecha de modificación del archivo que hay en public/, en UTC. Se llama ANTES de borrar public/."""
    git: dict[str, str] = {}
    try:
        r = subprocess.run(["git", "log", "--format=%cs", "--name-only", "--", "public/pieces", "public/styles"],
                           cwd=AQUI.parent, capture_output=True, text=True, encoding="utf-8", timeout=120)
        if r.returncode == 0:
            git = parsear_git_log(r.stdout)
    except (OSError, subprocess.SubprocessError):
        pass
    semilla: dict = {"piezas": {}, "estilos": {}}
    for tipo, carpeta in (("piezas", "pieces"), ("estilos", "styles")):
        for f in (PUB / carpeta).glob("*.json") if (PUB / carpeta).exists() else []:
            semilla[tipo][f.stem] = git.get(f"public/{carpeta}/{f.name}") or datetime.fromtimestamp(f.stat().st_mtime, timezone.utc).date().isoformat()
    return semilla


def leer_fechas() -> dict | None:
    f = EXP / "fechas.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def hashes_exportados() -> dict:
    """Hash del JSON ya exportado de cada pieza y estilo (EXP/piezas, EXP/estilos)."""
    return {tipo: {f.stem: hash_item(json.loads(f.read_text(encoding="utf-8"))) for f in (EXP / carpeta).glob("*.json")}
            for tipo, carpeta in (("piezas", "piezas"), ("estilos", "estilos")) if (EXP / carpeta).exists()}


def escribir(p: Path, obj) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def lado_estilo(e: dict, idioma: str) -> dict:
    l = e.get(idioma) or {}
    return {k: texto(l.get(k)) for k in ("resumen", "vocabulario_visual", "composicion", "textura_y_tecnica", "tipografia",
                                          "por_que_poco_usado", "errores_al_imitarlo")} | {"ideas_hoy": lista(l.get("ideas_hoy"))[:5]}


def exportar_estilos(mini: list[dict], ids: IdsEnIngles) -> list[dict]:
    """Atlas de estilos: cada estilo con hasta 8 piezas del museo que se le parecen (por palabras clave)."""
    filas = ultimo_por_id(jsonl("estilos.jsonl"))
    idx = []
    bolsa = [(m["id"], {t.lower() for t in m["etiquetas"]}, (m["titulo"]["en"] + " " + m["titulo"]["es"]).lower()) for m in mini]
    for id_crudo, f in sorted(filas.items(), key=lambda kv: -int(kv[1]["base"].get("poco_usado", 3))):
        e, b = f.get("estilo") or {}, f["base"]
        if not (e.get("en") or {}).get("resumen"):
            continue
        id_ = ids.de("styles", slug(id_crudo), texto(b.get("nombre_en")))
        claves = {k.lower().strip() for k in lista(e.get("palabras_clave"))}
        puntos = []
        for pid, etiquetas, titulo in bolsa:
            s = sum(3 for k in claves if k in etiquetas) + sum(1 for k in claves if len(k) > 4 and k in titulo)
            if s >= 3:
                puntos.append((s, pid))
        ejemplos = [pid for _, pid in sorted(puntos, reverse=True)[:8]]
        estilo = {
            "id": id_, "nombre": {"en": texto(b.get("nombre_en")), "es": texto(b.get("nombre_es"))},
            "categoria": texto(b.get("categoria")), "epoca": texto(b.get("epoca")), "origen": texto(b.get("origen")),
            "poco_usado": int(b.get("poco_usado", 3)), "paleta": colores(e.get("paleta_hex")),
            "en": lado_estilo(e, "en"), "es": lado_estilo(e, "es"),
            "prompt_en": texto(e.get("prompt_en")), "palabras_prompt": lista(e.get("palabras_prompt"))[:12],
            "evitar_en_prompt": lista(e.get("evitar_en_prompt"))[:8], "referencias": lista(e.get("referencias_seguras"))[:8],
            "nota_cultural": texto(e.get("nota_cultural")), "ejemplos": ejemplos, "escrita_por": f.get("modelo", ""),
        }
        escribir(EXP / "estilos" / f"{id_}.json", estilo)
        idx.append({k: estilo[k] for k in ("id", "nombre", "categoria", "epoca", "origen", "poco_usado", "paleta")}
                   | {"resumen": {"en": estilo["en"]["resumen"], "es": estilo["es"]["resumen"]}, "n_ejemplos": len(ejemplos),
                      # Palabras clave para que el Taller relacione la idea de un proyecto con estilos.
                      "claves": sorted(claves)[:16]})
    escribir(EXP / "estilos.json", idx)
    return idx


def cine_corregido(correcciones: dict) -> list[dict] | None:
    """datos/cine.json (lo escribe cine.py) con las correcciones a mano de «cine» ya aplicadas. Se llama ANTES de borrar
    lo generado: una corrección que ya no cuadra (película que salió o texto que cambió) detiene el exportador."""
    src = D / "cine.json"
    pedidas = correcciones.get("cine", [])
    if not src.exists():
        if pedidas:
            raise SystemExit("correcciones.json: hay correcciones de cine pero no existe datos/cine.json.")
        return None
    pelis = json.loads(src.read_text(encoding="utf-8"))
    por_id = {p["id"]: p for p in pelis}
    for c in pedidas:
        p = por_id.get(c.get("pelicula"))
        if p is None:
            raise SystemExit(f"correcciones.json: la película {c.get('pelicula')} ya no está en el cine. Revisa la corrección.")
        aplicar_correccion(p, {"ruta": ["descripcion"], **c}, f"película {c['pelicula']}")
    return pelis


def exportar_cine(pelis: list[dict] | None) -> int:
    """Cine: export/cine.json, y de ahí a public/data/."""
    if pelis is None:
        return 0
    escribir(EXP / "cine.json", pelis)
    return len(pelis)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--inicio", default="2026-11-02", help="lunes en que abre la temporada")
    a = ap.parse_args()
    inicio = date.fromisoformat(a.inicio)

    # Solo dominio público y CC0 (decisión de Jossafat, 4-nov): CC BY es libre pero obliga a dar crédito, así que no entra.
    piezas = {p["id"]: p for p in jsonl("piezas.jsonl") if licencia_libre(p.get("licencia")) and not de_terceros(p)}
    fichas = ultimo_por_id(jsonl("fichas.jsonl"))
    capas = ultimo_por_id(jsonl("capas.jsonl"))
    salas_crudas = list(ultimo_por_id(jsonl("salas.jsonl")).values())

    respuestas: dict[str, list[str]] = {}
    resp_en = leer_respuestas_en()
    salas_de: dict[str, list[str]] = {}
    def valida(id_: str) -> bool:
        fi = (fichas.get(id_) or {}).get("ficha")
        return id_ in piezas and isinstance(fi, dict) and bool((fi.get("en") or {}).get("lo_que_se_ve")) and bool((fi.get("es") or {}).get("lo_que_se_ve"))

    corregidas_p = D / "temas_corregidos.json"
    corregidas = json.loads(corregidas_p.read_text(encoding="utf-8")) if corregidas_p.exists() else {}
    for s in salas_crudas:
        if s.get("tema", {}).get("id") in corregidas:
            s["tema"]["premisa_en"] = corregidas[s["tema"]["id"]]

    # Correcciones a mano: se validan TODAS antes de borrar nada (export/ y public/ no están en git).
    correcciones = leer_correcciones()
    corregir_premisas(salas_crudas, correcciones)
    por_pieza: dict[str, list[dict]] = {}
    for c in correcciones.get("piezas", []):
        por_pieza.setdefault(c["pieza"], []).append(c)
    id_crudo = {slug(i): i for i in fichas}

    def textos_de(sid: str) -> dict | None:
        """Lo corregible de una pieza (ficha y capa), armado igual que en la exportación."""
        i = id_crudo.get(sid)
        if i is None or not valida(i):
            return None
        fi = fichas[i].get("ficha") or {}
        return {"ficha": {"en": lado(fi, "en"), "es": lado(fi, "es")}, "capa": capa_publica((capas.get(i) or {}).get("capa"))[0]}

    probar_correcciones_de_piezas(por_pieza, textos_de)
    cine = cine_corregido(correcciones)

    # Registro de fechas de cambio: se lee (o se siembra) ANTES de borrar export/ y public/.
    fechas_previas = leer_fechas()
    semilla = semilla_de_fechas() if fechas_previas is None else {}

    for carpeta in (EXP, PUB / "rooms", PUB / "pieces", PUB / "styles", PUB / "salas", PUB / "piezas"):
        if carpeta.exists():
            shutil.rmtree(carpeta)

    ids = IdsEnIngles()
    salas = orden_salas([s for s in salas_crudas if s.get("recorrido")])
    lugar_t2 = {s["id"]: k for k, s in enumerate(x for x in salas if x.get("temporada", 1) == 2)}
    indice = []
    for i, s in enumerate(salas):
        rec = [r for r in s["recorrido"] if valida(r["id"])]
        if len(rec) < 6:
            continue
        abre, cierra = fechas_sala(i, lugar_t2.get(s["id"]), inicio)
        sid_sala = ids.de("rooms", slug(s["id"]), texto(s.get("titulo_en")))
        sala = {
            "id": sid_sala, "orden": i, "tipo": s["tema"].get("tipo", "tematica"),
            "titulo": {"en": texto(s.get("titulo_en")), "es": texto(s.get("titulo_es"))},
            "premisa": {"en": texto(s["tema"].get("premisa_en")), "es": texto(s["tema"].get("premisa_es"))},
            "texto": {"en": texto(s.get("texto_curatorial_en")), "es": texto(s.get("texto_curatorial_es"))},
            "para_agentes": {"en": texto(s.get("para_agentes_en")), "es": texto(s.get("para_agentes_es"))},
            "pregunta_final": {"en": texto(s.get("pregunta_final_en")), "es": texto(s.get("pregunta_final_es"))},
            "recorrido": [{"id": slug(r["id"]), "url": f"/pieces/{slug(r['id'])}.json?room={sid_sala}", "nota": {"en": texto(r.get("nota_en")), "es": texto(r.get("nota_es"))}} for r in rec],
            "cartel": cartel(s["id"], sid_sala),
            "abre": abre, "cierra": cierra,
        }
        if s.get("curada_por"):
            sala["temporada"] = s.get("temporada", 1)
            sala["curada_por"] = texto(s["curada_por"])
        for r in rec:
            salas_de.setdefault(slug(r["id"]), []).append(sid_sala)
        escribir(EXP / "salas" / f"{sala['id']}.json", sala)
        indice.append({k: sala[k] for k in ("id", "orden", "tipo", "titulo", "premisa", "cartel", "abre", "cierra")}
                      | {"n": len(rec), "portada": slug(rec[0]["id"])}
                      | ({"temporada": sala["temporada"]} if sala.get("temporada", 1) != 1 else {}))

    n = 0
    conteo_tipos: dict[str, int] = {}
    mini = []
    for id_, f in fichas.items():
        p = piezas.get(id_)
        fi = f.get("ficha") or {}
        if not valida(id_):
            continue
        capa, resp = capa_publica((capas.get(id_) or {}).get("capa"))
        sid = slug(id_)
        if resp:
            respuestas[sid] = [con_ingles(r, resp_en) for r in resp]
        en, es = lado(fi, "en"), lado(fi, "es")
        pieza = {
            "id": sid, "titulo": {"en": titulo_o_original(en["titulo"], p), "es": titulo_o_original(es["titulo"], p)},
            "titulo_original": texto(p.get("titulo")), "autor": texto(p.get("autor")).replace("Autor desconocido", "Unknown maker / Autor desconocido"), "fecha": texto(p.get("fecha")),
            "cultura": texto(p.get("cultura")), "tecnica": texto(p.get("tecnica")), "tecnica_en": tecnica_en(texto(p.get("tecnica"))),
            "fuente": texto(p.get("fuente")),
            "licencia": texto(p.get("licencia")), "licencia_en": licencia_en(texto(p.get("licencia"))), "licencia_url": texto(p.get("licencia_url")), "credito": texto(p.get("credito")),
            "url_original": texto(p.get("url_original")), "imagen_url": texto(p.get("imagen_url")),
            "ficha": {"en": en, "es": es},
            "etiquetas": {"en": lista(fi.get("etiquetas_en"))[:15], "es": lista(fi.get("etiquetas_es"))[:15]},
            "objetos": lista(fi.get("objetos_visibles"))[:20], "colores": colores(fi.get("colores_hex")),
            "animo": lista(fi.get("animo"))[:5], "epoca": texto(fi.get("epoca_aprox")),
            "certeza": texto(fi.get("certeza")) or "media", "advertencias": lista(fi.get("advertencias"))[:5],
            "capa": capa, "salas": salas_de.get(sid, []),
            "escrita_por": f.get("modelo", ""),
        }
        for c in por_pieza.get(sid, []):
            aplicar_correccion(pieza, c, sid)
        marcar_tipos(pieza["capa"], resp, resp_en, pieza["ficha"])
        for r in (pieza["capa"] or {}).get("retos", []):
            conteo_tipos[r["tipo"]] = conteo_tipos.get(r["tipo"], 0) + 1
        escribir(EXP / "piezas" / f"{sid}.json", pieza)
        mini.append({"id": sid, "titulo": pieza["titulo"], "autor": pieza["autor"], "fecha": pieza["fecha"],
                     "fuente": pieza["fuente"], "imagen_url": pieza["imagen_url"], "colores": pieza["colores"],
                     "etiquetas": pieza["etiquetas"]["en"][:8], "salas": pieza["salas"]})
        n += 1

    # Carteles de salas que ya no existen o con id viejo: fuera (no los borra el rmtree de arriba porque cuestan generarlos).
    vigentes = {f"{s['id']}{suf}" for s in indice for suf in (".webp", "-720.webp")}
    for f in (PUB / "carteles").glob("*.webp") if (PUB / "carteles").exists() else []:
        if f.name not in vigentes:
            f.unlink()

    estilos_idx = exportar_estilos(mini, ids)
    ids.guardar()

    escribir(EXP / "salas.json", indice)
    cine_n = exportar_cine(cine)
    escribir(EXP / "piezas.json", mini)
    escribir(EXP / "respuestas.json", respuestas)
    shutil.copytree(EXP / "salas", PUB / "rooms")
    shutil.copytree(EXP / "piezas", PUB / "pieces")
    # Gemelos en Markdown para lectores que prefieren texto
    idx = {m["id"]: m for m in mini}
    for pj in (PUB / "rooms").glob("*.json"):
        pj.with_suffix(".md").write_text(md_sala(json.loads(pj.read_text(encoding="utf-8")), idx), encoding="utf-8")
    for pj in (PUB / "pieces").glob("*.json"):
        pj.with_suffix(".md").write_text(md_pieza(json.loads(pj.read_text(encoding="utf-8"))), encoding="utf-8")
    if (EXP / "estilos").exists():
        shutil.copytree(EXP / "estilos", PUB / "styles")
        for sj in (PUB / "styles").glob("*.json"):
            sj.with_suffix(".md").write_text(md_estilo(json.loads(sj.read_text(encoding="utf-8"))), encoding="utf-8")
        (PUB / "styles" / "llms.txt").write_text(llms_estilos(estilos_idx), encoding="utf-8")
    escribir(EXP / "fechas.json", fechas_nuevas(fechas_previas, hashes_exportados(), hoy_utc(), semilla))
    (PUB / "data").mkdir(parents=True, exist_ok=True)
    for nombre in ("salas.json", "piezas.json", "estilos.json"):
        shutil.copy(EXP / nombre, PUB / "data" / nombre)
    if (EXP / "cine.json").exists():
        shutil.copy(EXP / "cine.json", PUB / "data" / "cine.json")
    print(f"salas {len(indice)} · piezas {n} · con retos {len(respuestas)} · carteles {sum(1 for s in indice if s['cartel'])} · estilos {len(estilos_idx)} · cine {cine_n} · retos {conteo_tipos}")
    print("temporada:", indice[0]["abre"] if indice else "-", "→", max((s["cierra"] for s in indice), default="-"))


if __name__ == "__main__":
    main()
