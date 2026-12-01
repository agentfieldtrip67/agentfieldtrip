"""Rescata lo ya pagado que llegó con JSON roto (fichas_crudas.jsonl y capas_crudas.jsonl) sin volver a llamar a la API.

Uso:  .venv\\Scripts\\python.exe rescatar.py
"""
from __future__ import annotations

import json
from pathlib import Path

from apis import json_de_texto

D = Path(__file__).resolve().parent / "datos"


def ids(nombre: str) -> set[str]:
    p = D / nombre
    if not p.exists():
        return set()
    out = set()
    for l in p.read_text(encoding="utf-8").splitlines():
        try:
            out.add(json.loads(l)["id"])
        except (ValueError, KeyError):
            pass
    return out


def rescatar(crudas: str, destino: str, clave: str, modelo: str, valida) -> tuple[int, int]:
    p = D / crudas
    if not p.exists():
        return 0, 0
    ya = ids(destino)
    ok = mal = 0
    with (D / destino).open("a", encoding="utf-8") as f:
        for l in p.read_text(encoding="utf-8").splitlines():
            try:
                fila = json.loads(l)
                if fila["id"] in ya:
                    continue
                obj = json_de_texto(fila["texto"])
                valida(obj)
            except (ValueError, KeyError, TypeError, AssertionError):
                mal += 1
                continue
            f.write(json.dumps({"id": fila["id"], "modelo": modelo, clave: obj, "rescatada": True}, ensure_ascii=False) + "\n")
            ya.add(fila["id"])
            ok += 1
    return ok, mal


def _ficha(o):
    assert o["es"]["lo_que_se_ve"] and o["en"]["lo_que_se_ve"]


def _capa(o):
    assert o["voces"]


if __name__ == "__main__":
    print("fichas rescatadas/no:", rescatar("fichas_crudas.jsonl", "fichas.jsonl", "ficha", "muse-spark-open-1026", _ficha))
    print("capas rescatadas/no:", rescatar("capas_crudas.jsonl", "capas.jsonl", "capa", "muse-spark-open-1026", _capa))
