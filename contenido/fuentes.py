"""Recolectores de piezas con licencia libre. Escriben datos/piezas.jsonl (una pieza por línea, sin repetir id).

Solo entran: CC0, dominio público, o CC BY (atribución). Nada de CC BY-SA, NC ni ND. La licencia se revisa pieza
por pieza y se guarda con su enlace y su crédito. Enlazamos al original: aquí no se copian archivos.

Uso:  .venv\\Scripts\\python.exe fuentes.py [--cleveland 2500] [--nasa 1200] [--commons 800]
"""
from __future__ import annotations

import argparse
import json
import random
import re
import threading
import time
from pathlib import Path

import requests

DATOS = Path(__file__).resolve().parent / "datos"
SALIDA = DATOS / "piezas.jsonl"
UA = {"User-Agent": "museo-agentes/0.1 (prototipo personal, sin fines comerciales)"}
_lock = threading.Lock()


def _ya() -> set[str]:
    if not SALIDA.exists():
        return set()
    ids = set()
    for l in SALIDA.read_text(encoding="utf-8").splitlines():
        try:
            ids.add(json.loads(l)["id"])
        except (ValueError, KeyError):
            pass
    return ids


VISTOS = _ya()


def guardar(p: dict) -> bool:
    with _lock:
        if p["id"] in VISTOS:
            return False
        VISTOS.add(p["id"])
        DATOS.mkdir(parents=True, exist_ok=True)
        with SALIDA.open("a", encoding="utf-8") as f:
            f.write(json.dumps(p, ensure_ascii=False) + "\n")
        return True


def _get(url: str, **kw):
    for i in range(4):
        try:
            r = requests.get(url, headers=UA, timeout=30, **kw)
            if r.status_code == 200:
                return r.json()
            if r.status_code in (429, 503):
                time.sleep(5 * (i + 1))
                continue
            return None
        except (requests.RequestException, ValueError):
            time.sleep(2 * (i + 1))
    return None


def limpiar(t) -> str:
    return re.sub(r"<[^>]+>", "", str(t or "")).strip()


# ---------------- Cleveland Museum of Art (Open Access, CC0) ----------------
def cleveland(n: int) -> int:
    hechos = 0
    total = (_get("https://openaccess-api.clevelandart.org/api/artworks/?cc0=1&has_image=1&limit=1") or {}).get("info", {}).get("total", 30000)
    saltos = random.sample(range(0, max(total - 100, 1), 100), k=min(n // 100 + 5, max(total // 100, 1)))
    for skip in saltos:
        d = _get(f"https://openaccess-api.clevelandart.org/api/artworks/?cc0=1&has_image=1&limit=100&skip={skip}")
        for a in (d or {}).get("data", []):
            img = ((a.get("images") or {}).get("web") or {}).get("url")
            if not img or a.get("share_license_status") != "CC0":
                continue
            autores = "; ".join(limpiar(c.get("description")) for c in a.get("creators") or []) or "Autor desconocido"
            ok = guardar({
                "id": f"cma-{a['id']}", "fuente": "Cleveland Museum of Art", "tipo": "imagen",
                "titulo": limpiar(a.get("title")), "autor": autores, "fecha": limpiar(a.get("creation_date")),
                "cultura": "; ".join(a.get("culture") or []), "tecnica": limpiar(a.get("technique")),
                "categoria": limpiar(a.get("type")), "departamento": limpiar(a.get("department")),
                "descripcion_fuente": limpiar(a.get("wall_description") or a.get("description") or a.get("fun_fact") or "")[:1500],
                "licencia": "CC0-1.0", "licencia_url": "https://creativecommons.org/publicdomain/zero/1.0/",
                "credito": f"Cleveland Museum of Art, {limpiar(a.get('creditline'))}".strip(", "),
                "url_original": a.get("url"), "imagen_url": img,
            })
            hechos += ok
            if hechos >= n:
                return hechos
    return hechos


# ---------------- NASA Image and Video Library ----------------
TEMAS_NASA = ["nebula", "galaxy", "aurora", "earth from space", "astronaut", "mars surface", "jupiter", "saturn rings",
              "moon surface", "apollo", "hubble", "webb telescope", "solar flare", "comet", "rocket launch",
              "space station", "hurricane from space", "volcano from space", "desert from orbit", "glacier",
              "city lights night", "eclipse", "supernova", "star cluster", "pluto", "venus", "mercury planet",
              "asteroid", "lunar module", "spacewalk", "wind tunnel", "x-15", "space shuttle", "rover", "ice from space",
              "coral reef from space", "river delta", "clouds from orbit", "sunrise from orbit", "milky way",
              "black hole", "exoplanet illustration", "saturn moon", "europa", "titan", "nebula infrared",
              "solar system", "spacesuit", "mission control", "lightning from space"]


TERCEROS = re.compile(r"\b(esa|european space agency|jaxa|japan aerospace|csa|canadian space agency|eso|european southern observatory|roscosmos|getty|reuters|ap photo|associated press|afp|dlr|cnes|isro)\b")


def credito_de_terceros(texto: str) -> bool:
    """ESA/Hubble (CC BY 4.0), JAXA, agencias de prensa…: no son obra del gobierno de EUA."""
    return bool(TERCEROS.search(re.sub(r"[^\w]+", " ", (texto or "").lower())))


def nasa(n: int) -> int:
    hechos = 0
    por_tema = max(n // len(TEMAS_NASA) + 1, 10)
    for tema in TEMAS_NASA:
        d = _get("https://images-api.nasa.gov/search", params={"q": tema, "media_type": "image", "page_size": min(por_tema * 2, 100)})
        cuenta = 0
        for it in ((d or {}).get("collection") or {}).get("items", []):
            dat = (it.get("data") or [{}])[0]
            links = it.get("links") or []
            img = next((l.get("href") for l in links if l.get("rel") == "preview"), None)
            texto = json.dumps(dat, ensure_ascii=False).lower()
            if not img or "©" in texto or "copyright" in texto or "courtesy" in texto or credito_de_terceros(texto):
                continue  # NASA no tiene derechos, pero algunas imágenes son de terceros (ESA/Hubble es CC BY)
            ok = guardar({
                "id": f"nasa-{dat.get('nasa_id')}", "fuente": "NASA Image and Video Library", "tipo": "imagen",
                "titulo": limpiar(dat.get("title")), "autor": limpiar(dat.get("photographer") or dat.get("secondary_creator") or dat.get("center") or "NASA"),
                "fecha": (dat.get("date_created") or "")[:10], "cultura": "", "tecnica": "Fotografía / imagen científica",
                "categoria": "Espacio y ciencia", "departamento": dat.get("center", ""),
                "descripcion_fuente": limpiar(dat.get("description"))[:1500],
                "licencia": "Dominio público (NASA)", "licencia_url": "https://www.nasa.gov/nasa-brand-center/images-and-media/",
                "credito": f"NASA/{dat.get('center', '')}".rstrip("/"),
                "url_original": f"https://images.nasa.gov/details/{dat.get('nasa_id')}", "imagen_url": img.replace("~thumb", "~medium"),
            })
            hechos += ok
            cuenta += ok
            if cuenta >= por_tema:
                break
        if hechos >= n:
            break
    return hechos


# ---------------- Wikimedia Commons: imágenes destacadas con licencia libre ----------------
LIC_OK = re.compile(r"^(cc0|public domain|pd|pdm|cc by \d|cc-by-\d|cc by-\d)", re.I)


def commons(n: int) -> int:
    hechos = 0
    cont = {}
    api = "https://commons.wikimedia.org/w/api.php"
    while hechos < n:
        params = {"action": "query", "format": "json", "generator": "categorymembers",
                  "gcmtitle": "Category:Featured pictures on Wikimedia Commons", "gcmtype": "file", "gcmlimit": 50,
                  "gcmsort": "timestamp", "gcmdir": "desc",
                  "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 1024, **cont}
        d = _get(api, params=params)
        if not d:
            break
        for pg in (d.get("query") or {}).get("pages", {}).values():
            ii = (pg.get("imageinfo") or [{}])[0]
            md = ii.get("extmetadata") or {}
            lic = limpiar((md.get("LicenseShortName") or {}).get("value"))
            if not LIC_OK.match(lic) or "sa" in lic.lower().replace("usage", ""):
                continue
            artista = limpiar((md.get("Artist") or {}).get("value")) or "Autor en Wikimedia Commons"
            ok = guardar({
                "id": f"wmc-{pg.get('pageid')}", "fuente": "Wikimedia Commons (imágenes destacadas)", "tipo": "imagen",
                "titulo": limpiar((md.get("ObjectName") or {}).get("value")) or pg.get("title", "").replace("File:", "").rsplit(".", 1)[0],
                "autor": artista[:200], "fecha": limpiar((md.get("DateTimeOriginal") or {}).get("value"))[:40],
                "cultura": "", "tecnica": "", "categoria": "Fotografía destacada", "departamento": "",
                "descripcion_fuente": limpiar((md.get("ImageDescription") or {}).get("value"))[:1500],
                "licencia": lic, "licencia_url": limpiar((md.get("LicenseUrl") or {}).get("value")),
                "credito": f"{artista[:120]} / Wikimedia Commons, {lic}",
                "url_original": ii.get("descriptionurl"), "imagen_url": ii.get("thumburl") or ii.get("url"),
            })
            hechos += ok
        if "continue" not in d:
            break
        cont = d["continue"]
    return hechos


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cleveland", type=int, default=2500)
    ap.add_argument("--nasa", type=int, default=1200)
    ap.add_argument("--commons", type=int, default=900)
    a = ap.parse_args()
    res = {}
    hilos = [threading.Thread(target=lambda k=k, f=f, n=n: res.__setitem__(k, f(n)))
             for k, f, n in (("cleveland", cleveland, a.cleveland), ("nasa", nasa, a.nasa), ("commons", commons, a.commons))]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()
    print("nuevas:", res, "· total en archivo:", len(VISTOS))


if __name__ == "__main__":
    main()
