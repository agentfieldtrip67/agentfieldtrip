"""Avisa a los buscadores (IndexNow: Bing, Yandex, Seznam, Naver…) qué páginas tiene agentfieldtrip.com.

Lee el sitemap EN VIVO y manda sus URLs a https://api.indexnow.org/indexnow. Se corre después de publicar, cuando hay
páginas nuevas. No necesita cuenta: la prueba de que el sitio es nuestro es el archivo de la llave, que vive en
public/<LLAVE>.txt y se publica con el sitio (la llave es pública por diseño; no es un secreto).

Uso:  python herramientas/indexnow.py [--seco]
  --seco  solo cuenta las URLs y comprueba la llave, sin mandar nada.
Sale con 0 si el aviso se aceptó (HTTP 200 o 202).
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

HOST = "agentfieldtrip.com"
LLAVE = "e2e2c74a40a0d26faa70ad930b4bf979"
UA = "museo-indexnow/1"
TOPE = 10_000  # IndexNow acepta hasta 10,000 URLs por envío


def leer(url: str) -> tuple[int, str]:
    req = urllib.request.Request(url, headers={"user-agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except urllib.error.URLError as e:  # DNS, tiempo agotado, sin red
        return 0, str(e.reason)


def del_sitio(u: str) -> bool:
    partes = urllib.parse.urlsplit(u)
    return partes.scheme == "https" and partes.hostname == HOST


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--seco", action="store_true")
    a = p.parse_args()

    ubicacion = f"https://{HOST}/{LLAVE}.txt"
    status, cuerpo = leer(ubicacion)
    if status != 200 or cuerpo.strip() != LLAVE:
        print(f"FALLA llave: {ubicacion} dio {status}; ¿ya se publicó public/{LLAVE}.txt?")
        return 1
    print(f"OK    llave publicada en {ubicacion}")

    status, xml = leer(f"https://{HOST}/sitemap.xml")
    if status != 200:
        print(f"FALLA sitemap: {status}")
        return 1
    todas = list(dict.fromkeys(html.unescape(u.strip()) for u in re.findall(r"<loc>([^<]+)</loc>", xml)))
    urls = [u for u in todas if del_sitio(u)]
    if len(urls) > TOPE:
        print(f"AVISO {len(urls) - TOPE} URLs quedan fuera: IndexNow acepta {TOPE} por envío")
        urls = urls[:TOPE]
    print(f"OK    {len(urls)} URLs en el sitemap")
    if a.seco:
        return 0

    datos = json.dumps({"host": HOST, "key": LLAVE, "keyLocation": ubicacion, "urlList": urls}).encode()
    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=datos,
        method="POST",
        headers={"user-agent": UA, "content-type": "application/json; charset=utf-8"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            codigo = r.status
    except urllib.error.HTTPError as e:
        codigo = e.code
    except urllib.error.URLError as e:
        print(f"FALLA sin conexión con IndexNow: {e.reason}")
        return 1
    # 200 = recibido; 202 = recibido, la llave se valida después; 403 = llave no válida; 422 = URLs de otro host; 429 = demasiados envíos.
    print(("OK   " if codigo in (200, 202) else "FALLA") + f" IndexNow respondió {codigo}")
    return 0 if codigo in (200, 202) else 1


if __name__ == "__main__":
    sys.exit(main())
