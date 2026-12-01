"""Control de gasto del motor de contenido. Toda llamada que cuesta pasa por aquí.

Tres frenos, todos en el código:
1. Tope por proveedor (Meta y Baseten), por debajo del saldo que queda, para que nada caiga en la tarjeta.
2. Hora de corte: ninguna llamada nueva sale después de las 19:45 de CDMX del 4-nov-2026 (los créditos vencen a las 20:00).
3. Archivo datos/ALTO: si existe, no sale ninguna llamada más.

Cada llamada aparta su peor caso antes de salir y lo cambia por el costo real al volver. Si no se sabe si cobró
(falla de red o error 5xx), lo apartado se queda como gastado: siempre del lado seguro.

También vigila el registro de Retina (solo lo lee): lo que Retina gaste hoy después de arrancar el motor se resta
de nuestros topes, porque sale de las mismas llaves.
"""
from __future__ import annotations

import json
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
DATOS = AQUI / "datos"
REGISTRO = DATOS / os.environ.get("MUSEO_REGISTRO", "costos.jsonl")
ALTO = DATOS / "ALTO"

# Topes de gasto por proveedor, en USD. Se cambian con las variables de entorno.
TOPES = {"meta": float(os.environ.get("MUSEO_TOPE_META", "114")), "baseten": float(os.environ.get("MUSEO_TOPE_BASETEN", "60"))}

# CDMX es UTC-6 todo el año (sin horario de verano desde 2022). Corte: 19:45 CDMX = 01:45 UTC del 5-nov.
CORTE_UTC = datetime(2026, 11, 5, 1, 45, tzinfo=timezone.utc)

RETINA_REGISTRO = Path(os.environ.get(
    "MUSEO_RETINA_COSTOS", "costos-equipo.jsonl"))


class Alto(RuntimeError):
    """No sale la llamada: tope, hora de corte o archivo ALTO."""


def _sumar_retina() -> dict:
    tot = {"meta": 0.0, "baseten": 0.0}
    try:
        texto = RETINA_REGISTRO.read_text(encoding="utf-8")
    except OSError:
        return tot
    for linea in texto.splitlines():
        try:
            f = json.loads(linea)
            usd = float(f.get("usd", 0) or 0)
        except (ValueError, TypeError, AttributeError):
            continue
        tot["baseten" if str(f.get("servicio", "")).startswith("baseten") else "meta"] += usd
    return tot


class Gasto:
    def __init__(self) -> None:
        DATOS.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._reservas: dict[str, tuple[str, float]] = {}
        self.gastado = {"meta": 0.0, "baseten": 0.0}
        if REGISTRO.exists():  # al reanudar, lo ya gastado por el motor cuenta
            for linea in REGISTRO.read_text(encoding="utf-8").splitlines():
                try:
                    f = json.loads(linea)
                    self.gastado[f["proveedor"]] += float(f["usd"])
                except (ValueError, KeyError, TypeError):
                    continue
        base = DATOS / "retina_base.json"
        if base.exists():
            self._retina_base = json.loads(base.read_text(encoding="utf-8"))
        else:
            self._retina_base = _sumar_retina()
            base.write_text(json.dumps(self._retina_base), encoding="utf-8")
        self._retina_extra = {"meta": 0.0, "baseten": 0.0}
        self._retina_visto = 0.0

    def _retina(self) -> dict:
        """Lo que Retina gastó desde que arrancó el motor. Se relee cada 60 s como máximo."""
        if os.environ.get("MUSEO_SIN_RETINA"):  # la llave anterior no la usa Retina
            return {"meta": 0.0, "baseten": 0.0}
        if time.time() - self._retina_visto > 60:
            ahora = _sumar_retina()
            self._retina_extra = {k: max(0.0, ahora[k] - self._retina_base.get(k, 0.0)) for k in ahora}
            self._retina_visto = time.time()
        return self._retina_extra

    def tope(self, prov: str) -> float:
        return TOPES[prov] - self._retina()[prov]

    def apartado(self, prov: str) -> float:
        return sum(u for p, u in self._reservas.values() if p == prov)

    def disponible(self, prov: str) -> float:
        with self._lock:
            return self.tope(prov) - self.gastado[prov] - self.apartado(prov)

    def puede_salir(self) -> None:
        if ALTO.exists():
            raise Alto("Existe datos/ALTO.")
        if datetime.now(timezone.utc) >= CORTE_UTC:
            raise Alto("Hora de corte (19:45 CDMX).")

    def reservar(self, prov: str, peor_usd: float) -> str:
        self.puede_salir()
        if not (peor_usd >= 0):
            raise Alto(f"Costo estimado inválido: {peor_usd!r}")
        with self._lock:
            libre = self.tope(prov) - self.gastado[prov] - self.apartado(prov)
            if peor_usd > libre:
                raise Alto(f"Tope de {prov}: quedan USD {libre:.3f} y la llamada podría costar {peor_usd:.3f}.")
            rid = uuid.uuid4().hex
            self._reservas[rid] = (prov, peor_usd)
            return rid

    def soltar(self, rid: str) -> None:
        """La API contestó con error 4xx: no cobró."""
        with self._lock:
            self._reservas.pop(rid, None)

    def quedarse(self, rid: str, etapa: str, modelo: str) -> None:
        """No se sabe si cobró: lo apartado pasa a gastado."""
        with self._lock:
            prov, usd = self._reservas.pop(rid, ("meta", 0.0))
        self._anotar(prov, etapa, modelo, usd, incierto=True)

    def cerrar(self, rid: str, etapa: str, modelo: str, usd: float, **extra) -> None:
        with self._lock:
            prov, _ = self._reservas.pop(rid, ("meta", 0.0))
        self._anotar(prov, etapa, modelo, usd, **extra)

    def _anotar(self, prov: str, etapa: str, modelo: str, usd: float, **extra) -> None:
        fila = {"fecha": datetime.now(timezone.utc).isoformat(timespec="seconds"), "proveedor": prov,
                "etapa": etapa, "modelo": modelo, "usd": round(usd, 6), **extra}
        with self._lock:
            self.gastado[prov] += usd
            with REGISTRO.open("a", encoding="utf-8") as f:
                f.write(json.dumps(fila, ensure_ascii=False) + "\n")
                f.flush()
                os.fsync(f.fileno())

    def resumen(self) -> str:
        r = self._retina()
        partes = []
        for p in ("meta", "baseten"):
            partes.append(f"{p}: gastado {self.gastado[p]:.2f} · apartado {self.apartado(p):.2f} · "
                          f"tope {self.tope(p):.2f} (Retina hoy {r[p]:.2f})")
        falta = str(max(CORTE_UTC - datetime.now(timezone.utc), timedelta(0))).split(".")[0]
        return " | ".join(partes) + f" | corte en {falta}"
