"""Genera migrations/0006_ids_en.sql: pasa al inglés los ids de sala y las rutas ya guardadas en la tabla visitas.

Desde el 5-nov-2026 las salas, los estilos y dos edificios tienen dirección en inglés (contenido/ids_en.json). Las
visitas guardadas antes tienen el id viejo; sin esto, el pasaporte de un agente contaría dos veces la misma sala
(una con cada nombre) y el mapa no lo pondría en su edificio. El Worker además traduce al leer (worker/ids-viejos.ts),
así que las visitas que caigan entre la migración y el deploy tampoco se duplican.

Solo se insertan los pares viejo → nuevo; las rutas (/rooms/<id>, .json, .md) se arman en SQL. Se puede reintentar:
las tablas de paso se borran antes de crearse.

Uso: python herramientas/migracion_ids_en.py   (sobrescribe migrations/0006_ids_en.sql; solo lee ids_en.json)
"""
from __future__ import annotations

import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
IDS = json.loads((RAIZ / "contenido" / "ids_en.json").read_text(encoding="utf-8"))
SALIDA = RAIZ / "migrations" / "0006_ids_en.sql"
ZONAS = {"galeria": "gallery", "observatorio": "observatory"}


def q(s: str) -> str:
    """Literal SQL. Los ids solo traen a-z, 0-9 y guiones; se escapa igual por si acaso."""
    return "'" + s.replace("'", "''") + "'"


def main() -> None:
    pares = [(t, v, n) for t, m in (("rooms", IDS["rooms"]), ("styles", IDS["styles"]), ("zones", ZONAS)) for v, n in m.items() if v != n]
    l = [
        "-- Ids en inglés (5-nov-2026). Generado por herramientas/migracion_ids_en.py desde contenido/ids_en.json.",
        "-- Solo toca filas que todavía traen el id viejo. _ids_en es de paso: se borra al final (y antes, por si se reintenta).",
        "DROP TABLE IF EXISTS _ids_en;",
        "CREATE TABLE _ids_en (tipo TEXT NOT NULL, viejo TEXT NOT NULL, nuevo TEXT NOT NULL, PRIMARY KEY (tipo, viejo));",
    ]
    for i in range(0, len(pares), 200):  # SQLite acepta hasta 500 filas por VALUES
        l.append("INSERT INTO _ids_en(tipo, viejo, nuevo) VALUES " + ", ".join(f"({q(t)}, {q(v)}, {q(n)})" for t, v, n in pares[i:i + 200]) + ";")
    l.append("UPDATE visitas SET sala_id = (SELECT nuevo FROM _ids_en WHERE tipo = 'rooms' AND viejo = visitas.sala_id) "
             "WHERE sala_id IN (SELECT viejo FROM _ids_en WHERE tipo = 'rooms');")
    # /rooms/<id>, /styles/<id> y sus gemelos .json y .md; /zones/<id> sin gemelos.
    for tipo, exts in (("rooms", ("", ".json", ".md")), ("styles", ("", ".json", ".md")), ("zones", ("",))):
        pre = f"/{tipo}/"
        for ext in exts:
            medio = f"substr(ruta, {len(pre) + 1}, length(ruta) - {len(pre) + len(ext)})"
            filtro = f"ruta LIKE '{pre}%{ext}'" if ext else f"ruta LIKE '{pre}%'"
            l.append(f"UPDATE visitas SET ruta = '{pre}' || (SELECT nuevo FROM _ids_en WHERE tipo = '{tipo}' AND viejo = {medio.replace('ruta', 'visitas.ruta')}) || '{ext}' "
                     f"WHERE {filtro} AND {medio} IN (SELECT viejo FROM _ids_en WHERE tipo = '{tipo}');")
    l.append("DROP TABLE _ids_en;")
    SALIDA.write_text("\n".join(l) + "\n", encoding="utf-8", newline="\n")
    print(f"{SALIDA.name}: {len(pares)} pares, {len(l) - 2} sentencias, {SALIDA.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
