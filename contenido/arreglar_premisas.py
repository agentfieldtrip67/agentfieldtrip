"""Corrige las premisas en inglés de los temas que salieron con una instrucción filtrada
(«Describe blue-ness as the rule») traduciendo la premisa en español, que sí está bien.

Escribe datos/temas_corregidos.json {id: premisa_en}; exportar.py lo aplica. No toca temas.json.
Uso:  .venv\\Scripts\\python.exe arreglar_premisas.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from apis import GASTO, baseten_chat, json_de_texto

D = Path(__file__).resolve().parent / "datos"
MALA = re.compile(r"^(describe|write|list|propose)\b|as the rule", re.I)


def main() -> None:
    temas = json.loads((D / "temas.json").read_text(encoding="utf-8"))
    salida = D / "temas_corregidos.json"
    hechos = json.loads(salida.read_text(encoding="utf-8")) if salida.exists() else {}
    malos = [t for t in temas if (MALA.search(t.get("premisa_en", "")) or len(t.get("premisa_en", "")) < 25) and t["id"] not in hechos]
    print("por corregir:", len(malos))
    for i in range(0, len(malos), 20):
        tanda = [{"id": t["id"], "titulo_en": t["titulo_en"], "premisa_es": t["premisa_es"]} for t in malos[i:i + 20]]
        txt = baseten_chat("premisas", [
            {"role": "system", "content": "Translate each Spanish museum-room premise into natural, concise English (one sentence, same meaning). "
                                          "Reply ONLY with a JSON object mapping id to the English premise. No double quotes inside the texts."},
            {"role": "user", "content": json.dumps(tanda, ensure_ascii=False)}], max_tokens=4000)
        r = json_de_texto(txt)
        if isinstance(r, dict):
            hechos.update({k: str(v).strip() for k, v in r.items() if isinstance(v, str) and len(v) > 15 and not MALA.search(v)})
        salida.write_text(json.dumps(hechos, ensure_ascii=False, indent=1), encoding="utf-8")
    print("corregidas:", len(hechos), "·", GASTO.resumen())


if __name__ == "__main__":
    main()
