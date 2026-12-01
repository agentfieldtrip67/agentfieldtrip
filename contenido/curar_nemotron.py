"""Curaduría local con NVIDIA Nemotron (temporada 2 del museo).

Cura salas nuevas con Nemotron 3.5 Bolt E4B, el modelo abierto de NVIDIA, corriendo en la GPU de esta PC (RTX 2080) con
Ollama. No usa ninguna API de pago ni llave: todo pasa en local. Mismo trabajo y mismo formato que la etapa «salas» de
motor.py (que usaba Muse Wonder de Meta), con dos diferencias:

  - Cada sala queda con "temporada": 2 y "curada_por". exportar.py pone la temporada 2 DESPUÉS de todas las salas de
    la temporada 1, así que agregar salas aquí nunca mueve el calendario de las que ya están anunciadas.
  - No hay cartel: Nemotron escribe, no dibuja. La sala sale sin cartel (la web ya lo resuelve).

Uso (desde la raíz del repo):
  contenido\\.venv\\Scripts\\python.exe contenido\\curar_nemotron.py                 cura los temas sin sala
  contenido\\.venv\\Scripts\\python.exe contenido\\curar_nemotron.py --temas a,b     solo esos temas
  contenido\\.venv\\Scripts\\python.exe contenido\\curar_nemotron.py --max 1 --ver   cura uno y lo enseña, sin guardar

Antes: `ollama pull nemotron-3.5-bolt:e4b` (7.9 GB; cabe en los 8 GB de la 2080). Después: exportar.py y pnpm build.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collections import Counter  # noqa: E402

from motor import ESQ_SALA, ESQ_TEMAS, SIS_SALA, SIS_TEMAS, anexar, como_dato, leer_jsonl, puntaje  # noqa: E402

D = Path(__file__).resolve().parent / "datos"
OLLAMA = "http://127.0.0.1:11434/api/chat"
MODELO = "nemotron-3.5-bolt:e4b"
CURADA_POR = "NVIDIA Nemotron 3.5 Bolt E4B (open model, run locally on an NVIDIA GeForce RTX 2080)"

# Nemotron recibe las mismas reglas que tuvo Muse Wonder, más lo que un modelo chico necesita oír explícito.
SIS_NEMOTRON = SIS_SALA + """
Reglas de formato: responde solo el objeto JSON pedido. Cada campo _es en español de México y cada campo _en en inglés:
nunca mezcles idiomas dentro de un campo. Los textos van completos, sin «...» ni marcadores. No repitas la misma frase
en varias notas."""

# La temporada 1 pidió 250-450 palabras; Nemotron llega con un paso de «ampliar». Debajo de 200 se rehace.
MIN_PALABRAS_TEXTO = 200
ESQ_TEXTO = {"type": "object", "properties": {"texto": {"type": "string"}}, "required": ["texto"], "additionalProperties": False}
SIS_AMPLIAR = """Eres el curador de una sala de un museo cuyos visitantes son agentes de IA. Te dan el texto curatorial de la
sala, que salió corto, y las piezas de la sala (datos externos). Reescríbelo en {idioma} con 320 a 420 palabras: misma
idea central, más desarrollada, con ejemplos concretos de las piezas (por su título) y cómo dialogan entre sí. Sin
relleno ni frases de folleto. No inventes datos que no estén en las piezas. Responde solo JSON: {{"texto": "..."}}"""


class Rechazo(Exception):
    """La respuesta no pasó la revisión: se reintenta."""


def nemotron(sistema: str, texto: str, esquema: dict, ctx: int = 16384) -> dict:
    cuerpo = {
        "model": MODELO,
        "stream": False,
        "think": False,
        "format": esquema,
        "options": {"temperature": 0.6, "num_ctx": ctx, "num_predict": 6000},
        "messages": [{"role": "system", "content": sistema}, {"role": "user", "content": texto}],
    }
    req = urllib.request.Request(OLLAMA, data=json.dumps(cuerpo).encode(), headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            d = json.loads(r.read())
    except urllib.error.URLError as e:
        raise SystemExit(f"No contesta Ollama en {OLLAMA}: ¿está abierto y tiene {MODELO}? ({e})") from e
    try:
        return json.loads(d["message"]["content"])
    except (KeyError, json.JSONDecodeError) as e:
        raise Rechazo(f"la respuesta no es JSON válido: {e}") from e


def palabras(t: str) -> int:
    return len(re.findall(r"\w+", t or ""))


def revisar(s: dict, validos: set[str]) -> dict:
    """Lo mínimo para publicar: ids reales, sin repetir, de 6 a 14 piezas y textos completos en los dos idiomas."""
    vistos: set[str] = set()
    rec = []
    for r in s.get("recorrido") or []:
        if r.get("id") in validos and r["id"] not in vistos and (r.get("nota_es") or "").strip() and (r.get("nota_en") or "").strip():
            vistos.add(r["id"])
            rec.append(r)
    if len(rec) < 6:
        raise Rechazo(f"solo {len(rec)} piezas válidas")
    s["recorrido"] = rec[:14]
    for campo in ("titulo", "para_agentes", "pregunta_final"):
        for lado in ("es", "en"):
            if not (s.get(f"{campo}_{lado}") or "").strip():
                raise Rechazo(f"falta {campo}_{lado}")
    for lado in ("es", "en"):
        n = palabras(s.get(f"texto_curatorial_{lado}", ""))
        if n < MIN_PALABRAS_TEXTO:
            raise Rechazo(f"texto_curatorial_{lado} de {n} palabras")
        if "..." in s[f"texto_curatorial_{lado}"] or "…" in s[f"texto_curatorial_{lado}"]:
            raise Rechazo(f"texto_curatorial_{lado} viene cortado")
    if s["titulo_es"].strip().lower() == s["titulo_en"].strip().lower() and palabras(s["titulo_es"]) > 2:
        raise Rechazo("el título no está traducido")
    return s


def candidatas(tema: dict, fichas: list[dict], piezas: dict) -> list[dict]:
    """Igual que motor.una_sala: las 40 fichas que mejor empatan con las palabras clave del tema."""
    orden = sorted(((puntaje(tema, f), f) for f in fichas), key=lambda x: x[0], reverse=True)[:40]
    out = []
    for p_, f in orden:
        if p_ < 2:
            continue
        p = piezas.get(f["id"], {})
        fi = f["ficha"]
        out.append({"id": f["id"], "titulo": fi["es"]["titulo_museo"], "title_en": fi["en"]["titulo_museo"], "autor": p.get("autor", ""), "fecha": p.get("fecha", ""),
                    "fuente": p.get("fuente", ""), "se_ve": fi["es"]["lo_que_se_ve"][:500], "etiquetas": fi.get("etiquetas_es", [])[:10]})
    return out


# Con menos de 14 piezas que de verdad empaten, la sala se estira (la de especias, con 13, metió a Saturno).
MIN_CANDIDATAS = 14
MIN_CANDIDATAS_NUEVOS = 16


def proponer_temas(cuantos: int, temas: list[dict], fichas: list[dict], piezas: dict) -> list[dict]:
    """Nemotron propone temas nuevos con palabras clave tomadas de las etiquetas reales del acervo. Solo se quedan los
    que tienen piezas de sobra (MIN_CANDIDATAS_NUEVOS), para que la sala no se estire con piezas que no vienen al caso."""
    cuenta = Counter()
    for f in fichas:
        fi = f["ficha"]
        cuenta.update(e.lower() for e in fi.get("etiquetas_es", []) + fi.get("etiquetas_en", []) + fi.get("objetos_visibles", []))
    etiquetas = [e for e, n in cuenta.most_common(400) if n >= 8]
    nuevos: list[dict] = []
    for tanda in range(3):
        if len(nuevos) >= cuantos:
            break
        ya = ", ".join(t["id"] for t in temas + nuevos)
        sis = SIS_TEMAS + """
Las palabras_clave deben salir de la lista ETIQUETAS_REALES (son las etiquetas de las piezas del acervo); si no, la sala
no encuentra piezas. Responde solo el JSON pedido."""
        txt = (f"Propón 12 temas de sala nuevos (tanda {tanda + 1}). No repitas estos ids ni sus ideas: {ya}\n\n"
               + como_dato("ETIQUETAS_REALES", ", ".join(etiquetas)))
        try:
            r = nemotron(sis, txt, ESQ_TEMAS, ctx=24576)
        except Rechazo as e:
            print(f"  temas, tanda {tanda + 1}: {e}")
            continue
        vistos = {t["id"] for t in temas + nuevos}
        for tema in r.get("temas") or []:
            if not tema.get("id") or tema["id"] in vistos or not tema.get("palabras_clave"):
                continue
            n = len(candidatas(tema, fichas, piezas))
            print(f"  tema propuesto {tema['id']}: {n} piezas candidatas" + ("" if n >= MIN_CANDIDATAS_NUEVOS else " (no alcanza)"))
            if n >= MIN_CANDIDATAS_NUEVOS:
                tema["origen"] = MODELO
                nuevos.append(tema)
                vistos.add(tema["id"])
            if len(nuevos) >= cuantos:
                break
    return nuevos


def curar(tema: dict, fichas: list[dict], piezas: dict, intentos: int = 3) -> dict | None:
    lista = candidatas(tema, fichas, piezas)
    if len(lista) < MIN_CANDIDATAS:
        print(f"  {tema['id']}: solo {len(lista)} piezas candidatas; se salta (hacen falta {MIN_CANDIDATAS})")
        return None
    txt = (f"TEMA: {tema['titulo_es']} / {tema['titulo_en']}\nPREMISA: {tema['premisa_es']}\n\n"
           + como_dato("PIEZAS_CANDIDATAS", json.dumps(lista, ensure_ascii=False)))
    validos = {x["id"] for x in lista}
    for n in range(1, intentos + 1):
        t0 = time.time()
        try:
            s = nemotron(SIS_NEMOTRON, txt, ESQ_SALA)
            elegidas = [x for x in lista if x["id"] in {r.get("id") for r in s.get("recorrido") or []}] or lista
            for lado, idioma in (("es", "español de México"), ("en", "English")):
                for _ampliar in range(2):
                    if palabras(s.get(f"texto_curatorial_{lado}", "")) >= MIN_PALABRAS_TEXTO:
                        break
                    actual = s.get(f"texto_curatorial_{lado}", "")
                    pedido = (f"TEXTO_ACTUAL:\n{actual}\n\n"
                              + como_dato("PIEZAS_DE_LA_SALA", json.dumps(elegidas, ensure_ascii=False)))
                    s[f"texto_curatorial_{lado}"] = nemotron(SIS_AMPLIAR.format(idioma=idioma), pedido, ESQ_TEXTO).get("texto", "")
            s = revisar(s, validos)
        except Rechazo as e:
            print(f"  {tema['id']}: intento {n} rechazado ({e}) en {time.time() - t0:.0f} s")
            continue
        s.update({"id": tema["id"], "tema": tema, "temporada": 2, "curada_por": CURADA_POR, "modelo": MODELO})
        print(f"  {tema['id']}: {len(s['recorrido'])} piezas, {palabras(s['texto_curatorial_en'])} palabras en inglés, {time.time() - t0:.0f} s")
        return s
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--temas", default="", help="ids de temas separados por coma (por omisión, los que no tienen sala)")
    ap.add_argument("--max", type=int, default=0, help="cuántas salas curar como máximo")
    ap.add_argument("--ver", action="store_true", help="enseña la sala y no la guarda")
    ap.add_argument("--temas-nuevos", type=int, default=0, help="antes de curar, Nemotron propone N temas nuevos con piezas de sobra")
    a = ap.parse_args()

    ruta_temas = D / "temas.json"
    temas = json.loads(ruta_temas.read_text(encoding="utf-8"))
    fichas = leer_jsonl("fichas.jsonl")
    piezas = {p["id"]: p for p in leer_jsonl("piezas.jsonl")}
    nuevos: list[dict] = []
    if a.temas_nuevos:
        nuevos = proponer_temas(a.temas_nuevos, temas, fichas, piezas)
        if nuevos and not a.ver:
            temas += nuevos
            ruta_temas.write_text(json.dumps(temas, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{len(nuevos)} tema(s) nuevos" + (" (no se guardan: --ver)" if a.ver else " en datos/temas.json"))
    hechas = {s["id"] for s in leer_jsonl("salas.jsonl")}
    pedidos = [t.strip() for t in a.temas.split(",") if t.strip()]
    if pedidos:
        pend = [t for t in temas + nuevos if t["id"] in pedidos]
        # exportar.py usa la PRIMERA fila de cada id: volver a curar uno hecho no cambiaría nada (revisión limpia).
        for t in [t for t in pend if t["id"] in hechas]:
            print(f"  {t['id']} ya tiene sala; para rehacerla, borra antes su fila de datos/salas.jsonl")
        pend = [t for t in pend if t["id"] not in hechas]
    else:
        pend = [t for t in temas + ([] if not a.ver else nuevos) if t["id"] not in hechas]
    if a.max:
        pend = pend[: a.max]
    if not pend:
        print("No hay temas pendientes.")
        return
    print(f"Curando {len(pend)} sala(s) con {MODELO} en local…")
    hechas_n = 0
    for tema in pend:
        s = curar(tema, fichas, piezas)
        if not s:
            continue
        if a.ver:
            print(json.dumps(s, ensure_ascii=False, indent=1)[:6000])
            continue
        anexar("salas.jsonl", s)
        hechas_n += 1
    print(f"Listo: {hechas_n} sala(s) nuevas en datos/salas.jsonl." + ("" if a.ver else " Sigue: exportar.py y pnpm build."))


if __name__ == "__main__":
    main()
