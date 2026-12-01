"""Clientes de la API de Meta (Muse Spark, Muse Wonder, Muse Image) y de Baseten (Muse Spark Open).

Las llaves salen del .env de la raíz del proyecto (fuera de git). Nunca se imprimen ni se anotan.
Los errores solo muestran estado y mensaje, nunca cabeceras ni la petición.
"""
from __future__ import annotations

import base64
import json
import os
import random
import time
from pathlib import Path

import requests

from gasto import Alto, Gasto

RAIZ = Path(__file__).resolve().parents[1]
META = "https://api.meta.ai/v1"
BASETEN = "https://inference.baseten.co/v1"
SPARK_OPEN = "meta-models/muse-spark-open-1026"

# USD por millón de tokens (entrada, entrada en caché, salida). dev.meta.ai/docs/pricing-rate-limits, 26-oct-2026.
PRECIOS = {
    "muse-spark-1.3": (1.25, 0.15, 4.25),
    "muse-wonder-1.0": (4.00, 0.20, 20.00),
    SPARK_OPEN: (1.25, 0.15, 4.25),
}
PRECIO_IMAGEN = 0.01  # muse-image-1.0, por imagen
TIEMPO = (10, 240)
CHARS_POR_TOKEN = 3  # por lo alto, solo para apartar
TOKENS_IMAGEN = 2500  # una imagen adjunta, por lo alto

GASTO = Gasto()


def _env() -> None:
    ruta = RAIZ / ".env"
    if ruta.exists():
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            if "=" in linea and not linea.lstrip().startswith("#"):
                k, v = linea.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


_env()


class ErrorAPI(RuntimeError):
    pass


def _err(r: requests.Response) -> ErrorAPI:
    try:
        msg = r.json().get("error", {})
        msg = msg.get("message", "") if isinstance(msg, dict) else str(msg)
    except ValueError:
        msg = r.text[:200]
    return ErrorAPI(f"HTTP {r.status_code}: {msg[:300]}")


def _tokens_texto(obj) -> int:
    if isinstance(obj, str):
        return len(obj) // CHARS_POR_TOKEN + 1
    if isinstance(obj, dict):
        n = 0
        for k, v in obj.items():
            n += TOKENS_IMAGEN if k == "image_url" else _tokens_texto(v)
        return n
    if isinstance(obj, list):
        return sum(_tokens_texto(v) for v in obj)
    return 0


def _post(prov: str, url: str, llave: str, cuerpo: dict, peor: float, etapa: str, modelo: str):
    """POST con apartado. 429: espera y repite sin cobro. 5xx o red: lo apartado se queda y se aparta de nuevo."""
    cab = {"Authorization": f"Bearer {llave}", "Content-Type": "application/json"}
    for intento in range(6):
        rid = GASTO.reservar(prov, peor)
        try:
            r = requests.post(url, headers=cab, data=json.dumps(cuerpo), timeout=TIEMPO)
        except (requests.ConnectionError, requests.Timeout):
            GASTO.quedarse(rid, etapa, modelo)
            if intento >= 2:
                raise ErrorAPI("Sin respuesta de la API (red o tiempo).")
            time.sleep(2 ** intento + random.random())
            continue
        if r.status_code == 200:
            return r, rid
        if r.status_code == 429:
            GASTO.soltar(rid)
            espera = r.headers.get("Retry-After")
            try:
                espera = min(float(espera), 60) if espera else None
            except ValueError:
                espera = None
            time.sleep(espera or min(60, 2 ** intento) + random.random() * 2)
            continue
        if 400 <= r.status_code < 500:
            GASTO.soltar(rid)
            raise _err(r)
        GASTO.quedarse(rid, etapa, modelo)  # 5xx: puede haber cobrado
        if intento >= 2:
            raise _err(r)
        time.sleep(2 ** intento + random.random())
    raise ErrorAPI("Demasiados 429 seguidos.")


def meta_responder(etapa: str, cuerpo: dict) -> dict:
    """POST /v1/responses. Devuelve el JSON ya interpretado de la salida estructurada."""
    modelo = cuerpo["model"]
    pe, _, ps = PRECIOS[modelo]
    entrada = _tokens_texto({k: v for k, v in cuerpo.items() if k not in ("model", "max_output_tokens", "store", "reasoning")})
    peor = (entrada * pe + cuerpo["max_output_tokens"] * ps) / 1e6
    t0 = time.time()
    r, rid = _post("meta", f"{META}/responses", os.environ[os.environ.get("MUSEO_LLAVE_META", "MODEL_API_KEY")], cuerpo, peor, etapa, modelo)
    datos = r.json()
    uso = datos.get("usage") or {}
    cache = (uso.get("input_tokens_details") or {}).get("cached_tokens", 0) or 0
    ent, sal = uso.get("input_tokens", 0) or 0, uso.get("output_tokens", 0) or 0
    pe, pc, ps = PRECIOS[modelo]
    usd = (max(ent - cache, 0) * pe + cache * pc + sal * ps) / 1e6
    GASTO.cerrar(rid, etapa, modelo, usd, entrada=ent, salida=sal, segundos=round(time.time() - t0, 1))
    texto = "".join(c.get("text", "") for it in datos.get("output", []) if it.get("type") == "message"
                    for c in it.get("content", []) if c.get("type") == "output_text")
    return json.loads(texto)


def meta_imagen(etapa: str, prompt: str, destino: Path, tam: str = "1024x1024") -> None:
    modelo = "muse-image-1.0"
    cuerpo = {"model": modelo, "prompt": prompt, "n": 1, "size": tam, "response_format": "b64_json", "output_format": "png"}
    r, rid = _post("meta", f"{META}/images/generations", os.environ[os.environ.get("MUSEO_LLAVE_META", "MODEL_API_KEY")], cuerpo, PRECIO_IMAGEN, etapa, modelo)
    GASTO.cerrar(rid, etapa, modelo, PRECIO_IMAGEN)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(base64.b64decode(r.json()["data"][0]["b64_json"]))


def baseten_chat(etapa: str, mensajes: list[dict], max_tokens: int = 4000, esfuerzo: str = "low") -> str:
    pe, pc, ps = PRECIOS[SPARK_OPEN]
    peor = (_tokens_texto(mensajes) * pe + max_tokens * ps) / 1e6
    cuerpo = {"model": SPARK_OPEN, "messages": mensajes, "max_tokens": max_tokens, "reasoning_effort": esfuerzo}
    t0 = time.time()
    r, rid = _post("baseten", f"{BASETEN}/chat/completions", os.environ["BASETEN_API_KEY"], cuerpo, peor, etapa, SPARK_OPEN)
    datos = r.json()
    uso = datos.get("usage") or {}
    det = uso.get("prompt_tokens_details") or {}
    cache = (det.get("cached_tokens", 0) or 0) if isinstance(det, dict) else 0
    ent, sal = uso.get("prompt_tokens", 0) or 0, uso.get("completion_tokens", 0) or 0
    usd = (max(ent - cache, 0) * pe + cache * pc + sal * ps) / 1e6
    GASTO.cerrar(rid, etapa, SPARK_OPEN, usd, entrada=ent, salida=sal, segundos=round(time.time() - t0, 1))
    return datos["choices"][0]["message"].get("content") or ""


def json_de_texto(texto: str):
    """Baseten no tiene modo JSON: se pide en las instrucciones y aquí se rescata el bloque."""
    t = texto.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        t = t.rsplit("```", 1)[0]
    ini = min([i for i in (t.find("{"), t.find("[")) if i >= 0], default=-1)
    if ini < 0:
        raise ValueError("Sin JSON en la respuesta.")
    fin = max(t.rfind("}"), t.rfind("]"))
    bloque = t[ini:fin + 1]
    for cola in ("", "}", "]}", "}]}", "\"}]}"):  # a veces el modelo olvida cerrar el objeto
        try:
            return json.loads(bloque + cola)
        except ValueError:
            continue
    return json.loads(bloque)  # lanza el error original


__all__ = ["Alto", "ErrorAPI", "GASTO", "meta_responder", "meta_imagen", "baseten_chat", "json_de_texto"]
