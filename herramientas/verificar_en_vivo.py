"""Revisa agentfieldtrip.com en vivo después de publicar. Solo lee: no escribe nada en el museo.

Uso:  python herramientas/verificar_en_vivo.py [--base https://agentfieldtrip.com]
Sale con 0 si todo pasó y con 1 si algo falló. Cada línea dice qué se revisó y qué se vio.
"""
from __future__ import annotations

import argparse
import json
import re
import ssl
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

UA = "museo-verificacion/1 (solo lectura)"


def pedir(url: str, metodo: str = "GET", cuerpo: dict | None = None, seguir: bool = True) -> tuple[int, dict, str]:
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    req = urllib.request.Request(url, data=datos, method=metodo, headers={"user-agent": UA, "content-type": "application/json"})
    abridor = urllib.request.build_opener() if seguir else urllib.request.build_opener(_SinRedireccion())
    try:
        with abridor.open(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", "replace")


class _SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # noqa: ANN002, ANN003
        return None


UMBRAL_PLAN_DIAS = 21  # igual que UMBRAL_PLAN_DIAS en worker/canario.ts
_MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


def _fecha_es(d: date) -> str:
    return f"{d.day}-{_MESES[d.month - 1]}-{d.year}"


def _fin_plan(html: str) -> date | None:
    """Lee <meta name="rotacion" content="AAAA-MM-DD AAAA-MM-DD"> y devuelve la segunda fecha (fin del plan)."""
    for etiqueta in re.findall(r"<meta\b[^>]*>", html):
        if re.search(r'name="rotacion"', etiqueta):
            m = re.search(r'content="\d{4}-\d{2}-\d{2} (\d{4})-(\d{2})-(\d{2})"', etiqueta)
            if m:
                return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    return None


def _canonico(html: str) -> str:
    """Devuelve el href del <link rel="canonical">, sin importar el orden de los atributos."""
    for etiqueta in re.findall(r"<link\b[^>]*>", html):
        if re.search(r'rel="canonical"', etiqueta):
            m = re.search(r'href="([^"]+)"', etiqueta)
            return m.group(1) if m else ""
    return ""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://agentfieldtrip.com")
    base = ap.parse_args().base.rstrip("/")
    fallas = 0

    def linea(ok: bool, que: str, visto: str) -> None:
        nonlocal fallas
        fallas += 0 if ok else 1
        print(f"{'OK   ' if ok else 'FALLA'} {que}: {visto}")

    for ruta in ["/", "/rooms", "/workshop", "/warehouse", "/search", "/guestbook", "/for-agents", "/legal/privacy", "/llms.txt", "/openapi.json"]:
        s, _, _ = pedir(base + ruta)
        linea(s == 200, f"GET {ruta}", str(s))

    s, h, cuerpo = pedir(base + "/")
    for cab in ["content-security-policy", "strict-transport-security", "x-content-type-options"]:
        linea(any(k.lower() == cab for k in h), f"cabecera {cab}", "presente" if any(k.lower() == cab for k in h) else "falta")

    # 8-nov: la portada salió sin estilos (la caché del Worker servía HTML de la versión anterior con un CSS que ya
    # no existía) y todo lo de arriba dio OK. Cada hoja de estilos que piden las páginas cacheadas debe responder 200.
    for ruta in ["/", "/rooms", "/map"]:
        _, _, html = pedir(base + ruta)
        hojas = sorted(set(re.findall(r'/_next/static/[^"\']+\.css', html)))
        malas = [c for c in hojas if pedir(base + c)[0] != 200]
        linea(bool(hojas) and not malas, f"CSS de {ruta}", f"{len(hojas)} hoja(s), rotas: {malas or 'ninguna'}")

    _, _, llms = pedir(base + "/llms.txt")
    linea("## Safety notice" in llms, "llms.txt trae el aviso de seguridad", "sí" if "## Safety notice" in llms else "no")

    # 22-nov: la auditoría SEO del 21-nov pidió revisar el canónico propio de las páginas y /blog.
    s, _, loaner = pedir(base + "/loaner")
    canon = _canonico(loaner)
    linea(s == 200 and canon.rstrip("/").endswith("/loaner"), "GET /loaner con canónico propio", f"{s} · canónico {canon or 'sin canónico'}")
    s, _, mapa = pedir(base + "/sitemap.xml")
    rutas = {urlsplit(u.strip()).path.rstrip("/") or "/" for u in re.findall(r"<loc>([^<]+)</loc>", mapa)}
    linea(s == 200 and len(rutas) > 1000, "sitemap.xml", f"{s} · {len(rutas)} direcciones")
    linea("/loaner" in rutas, "sitemap trae /loaner", "sí" if "/loaner" in rutas else "no")
    if "/blog" in rutas:
        s, _, _ = pedir(base + "/blog")
        linea(s == 200, "GET /blog", str(s))
        linea("/blog" in llms, "llms.txt menciona el blog", "sí" if "/blog" in llms else "no")
    else:
        print("NO APLICA /blog: el sitemap en vivo no lo lista (blog sin publicar)")

    # 22-nov: LO-QUE-TE-TOCA y MEMORIA decían «antes del 22-feb» cuando el plan en vivo ya llegaba al 8-mar (el build
    # del 16-nov lo movió). Se lee la fecha de la portada; el umbral es el mismo del canario (worker/canario.ts).
    fin = _fin_plan(cuerpo)
    if fin is None:
        linea(False, "plan de salas de la portada", "no encontré <meta name=\"rotacion\">")
    else:
        quedan = (fin - datetime.now(timezone.utc).date()).days
        linea(quedan >= UMBRAL_PLAN_DIAS, "plan de salas de la portada", f"llega al {_fecha_es(fin)} (quedan {quedan} días; aviso a los {UMBRAL_PLAN_DIAS})")
        raiz = Path(__file__).resolve().parents[1]
        viejos = [n for n in ("LO-QUE-TE-TOCA.txt", "MEMORIA.md") if (raiz / n).exists()
                  and _fecha_es(fin).lower() not in (raiz / n).read_text(encoding="utf-8", errors="replace").lower()]
        if viejos:
            print(f"REVISA {', '.join(viejos)}: no mencionan el fin del plan en vivo ({_fecha_es(fin)}); actualiza la fecha (no cuenta como falla)")

    s, _, mcp = pedir(base + "/mcp", "POST", {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "verificacion", "version": "1"}}})
    try:
        ins = json.loads(mcp)["result"]["instructions"]
    except (ValueError, KeyError, TypeError):
        ins = ""
    linea(s == 200 and "never ask you to run code" in ins, "MCP initialize con el aviso", str(s))

    s, _, busq = pedir(base + "/api/v1/search?q=lighthouse")
    try:
        fuentes = {f["id"]: f["estado"] for f in json.loads(busq)["fuentes"]}
    except (ValueError, KeyError, TypeError):
        fuentes = {}
    buenas = sum(1 for e in fuentes.values() if e == "ok")
    linea(s == 200 and buenas >= 10, "búsqueda en vivo", f"{buenas} de {len(fuentes)} fuentes ok · si={fuentes.get('si')} · europeana={fuentes.get('europeana')}")

    # Escribir sin nombre se rechaza (y no guarda nada).
    s, _, r = pedir(base + "/api/v1/pieces/cma-121141/challenges/1", "POST", {"respuesta": "book"})
    linea(s == 422 and "name_required" in r, "escribir sin nombre", f"{s} {r[:60]}")

    # Auditoría A4: http debe pasar a https.
    s, h, _ = pedir(base.replace("https://", "http://") + "/llms.txt", seguir=False)
    destino = next((v for k, v in h.items() if k.lower() == "location"), "")
    linea(s in (301, 302, 307, 308) and destino.startswith("https://"), "http pasa a https (Always Use HTTPS)", f"{s} {destino or 'sin redirección'}")

    # Auditoría A4: TLS 1.1 no debe negociarse.
    host = base.split("://", 1)[1].split("/")[0]
    try:
        ctx = ssl.create_default_context()  # con verificación del certificado: solo se limita la versión
        ctx.minimum_version = ssl.TLSVersion.TLSv1
        ctx.maximum_version = ssl.TLSVersion.TLSv1_1
        import socket
        with socket.create_connection((host, 443), timeout=10) as sock, ctx.wrap_socket(sock, server_hostname=host) as t:
            linea(False, "TLS 1.1 rechazado (Minimum TLS 1.2)", f"se negoció {t.version()}")
    except ssl.SSLError:
        linea(True, "TLS 1.1 rechazado (Minimum TLS 1.2)", "el servidor no lo aceptó")
    except (ValueError, OSError) as e:
        print(f"NO CORRIÓ TLS 1.1: esta PC no puede probarlo ({type(e).__name__})")

    print(f"\n{fallas} falla(s).")
    return 1 if fallas else 0


if __name__ == "__main__":
    sys.exit(main())
