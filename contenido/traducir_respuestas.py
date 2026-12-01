"""Respuestas de los retos en inglés.

Las claves de los retos se escribieron solo en español («libro», «perro»), pero las preguntas también van en inglés:
un agente que contestaba «book» quedaba mal (reporte de un agente visitante, 5-nov). Aquí se arma el mapa
«clave en español -> respuestas en inglés» en datos/respuestas_en.json. exportar.py las suma como alternativas « / ».
datos/ no va a git: las respuestas nunca son públicas.

Uso:
  python contenido/traducir_respuestas.py --pendientes SALIDA.json   lista lo que falta traducir (para traductores externos)
  python contenido/traducir_respuestas.py --juntar ARCHIVO.json ...   suma traducciones {clave: [en, ...]} al mapa
  python contenido/traducir_respuestas.py --ollama [--modelo qwen3.5:9b] [--max N]   traduce lo que falta con Ollama local

Se salta solo lo que no necesita traducción: las claves que son cifras.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

AQUI = Path(__file__).resolve().parent
CAPAS = AQUI / "datos" / "capas.jsonl"
MAPA = AQUI / "datos" / "respuestas_en.json"
OLLAMA = "http://127.0.0.1:11434/api/chat"

INSTRUCCION = (
    "You translate the answer keys of museum quiz questions from Spanish to English.\n"
    "For each item you get the question in English and the expected answer in Spanish.\n"
    "Return the English answers an English-speaking visitor would type: the direct translation first, then up to 3\n"
    "short common variants (synonyms, the plain base word such as 'blue' for 'azul cobalto'). Keep numbers as digits.\n"
    "Keep proper names, codes and hex colors unchanged. 1 to 4 words per answer. No explanations.\n"
    'Answer only JSON: {"items": [{"k": <same k>, "en": ["...", "..."]}]}'
)

CIFRA_O_NUMERO = re.compile(r"[\d.,\s]+|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez", re.I)


def necesita(clave: str) -> bool:
    """False solo si la clave son cifras. Adivinar si «ya trae inglés» fallaba con «perro / gato» (revisión de
    Codex, 5-nov); traducir una clave que ya tenía inglés solo suma variantes."""
    alts = [a.strip() for a in re.split(r"\s*/\s*", clave) if a.strip()]
    return bool(alts) and not all(CIFRA_O_NUMERO.fullmatch(a) for a in alts)


def claves_con_pregunta() -> dict[str, str]:
    """Cada clave en español con una pregunta en inglés de ejemplo (la última capa de cada pieza, como exportar.py)."""
    ultimas: dict[str, dict] = {}
    with CAPAS.open(encoding="utf-8") as f:
        for linea in f:
            try:
                c = json.loads(linea)
            except json.JSONDecodeError:
                continue
            if c.get("id"):
                ultimas[c["id"]] = c.get("capa") or {}
    out: dict[str, str] = {}
    for capa in ultimas.values():
        for r in capa.get("retos") or []:
            if isinstance(r, dict):
                k = str(r.get("respuesta") or "").strip()
                if k and k not in out:
                    out[k] = str(r.get("pregunta_en") or "")[:300]
    return out


def leer_mapa() -> dict[str, list[str]]:
    return json.loads(MAPA.read_text(encoding="utf-8")) if MAPA.exists() else {}


def limpiar(en: object) -> list[str]:
    vistos, out = set(), []
    for x in en if isinstance(en, list) else []:
        s = str(x).strip()
        if s and len(s) <= 60 and "/" not in s and s.lower() not in vistos:
            vistos.add(s.lower())
            out.append(s)
    return out[:4]


def guardar(mapa: dict[str, list[str]]) -> None:
    MAPA.write_text(json.dumps(mapa, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")


def pendientes() -> list[dict]:
    mapa = leer_mapa()
    return [{"k": k, "question": q} for k, q in claves_con_pregunta().items() if necesita(k) and k not in mapa]


def ollama(modelo: str, tanda: list[dict]) -> dict[str, list[str]]:
    cuerpo = {
        "model": modelo, "stream": False, "format": "json", "think": False,
        # Contexto chico: con el de fábrica (65k) el modelo no cabe en los 8 GB de la 2080 y corre en parte en CPU.
        "options": {"temperature": 0.1, "num_ctx": 4096},
        "messages": [
            {"role": "system", "content": INSTRUCCION},
            {"role": "user", "content": json.dumps({"items": [{"k": x["k"], "question": x["question"], "answer_es": x["k"]} for x in tanda]}, ensure_ascii=False)},
        ],
    }
    req = urllib.request.Request(OLLAMA, data=json.dumps(cuerpo).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        datos = json.loads(json.loads(r.read())["message"]["content"])
    return {str(it.get("k")): limpiar(it.get("en")) for it in datos.get("items", []) if it.get("k")}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pendientes", metavar="SALIDA")
    ap.add_argument("--juntar", nargs="+", metavar="ARCHIVO")
    ap.add_argument("--ollama", action="store_true")
    ap.add_argument("--modelo", default="qwen3.5:9b")
    ap.add_argument("--tanda", type=int, default=20)
    ap.add_argument("--max", type=int, default=0)
    a = ap.parse_args()

    if a.pendientes:
        p = pendientes()
        Path(a.pendientes).write_text(json.dumps(p, ensure_ascii=False, indent=0), encoding="utf-8")
        print(f"pendientes: {len(p)} -> {a.pendientes}")
    elif a.juntar:
        mapa, validas = leer_mapa(), set(claves_con_pregunta())
        nuevas = 0
        for archivo in a.juntar:
            for k, en in json.loads(Path(archivo).read_text(encoding="utf-8")).items():
                en = limpiar(en)
                if k in validas and en:
                    nuevas += k not in mapa
                    mapa[k] = en
        guardar(mapa)
        print(f"mapa: {len(mapa)} claves ({nuevas} nuevas)")
    elif a.ollama:
        cola = pendientes()[: a.max or None]
        mapa, t0 = leer_mapa(), time.time()
        print(f"pendientes {len(cola)}", flush=True)
        for i in range(0, len(cola), a.tanda):
            try:
                mapa.update({k: v for k, v in ollama(a.modelo, cola[i : i + a.tanda]).items() if v})
            except Exception as e:  # noqa: BLE001 — una tanda mala no detiene la corrida; se reintenta al volver a correr
                print(f"tanda {i}: {type(e).__name__}", flush=True)
            guardar(mapa)
            print(f"{min(i + a.tanda, len(cola))}/{len(cola)} · {time.time() - t0:.0f} s", flush=True)
    else:
        ap.print_help()


if __name__ == "__main__":
    sys.exit(main())
