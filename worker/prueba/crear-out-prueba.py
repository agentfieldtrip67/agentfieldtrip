"""Crea un out/ MINIMO solo para probar el Worker (NO es el sitio real).
Uso: python worker/prueba/crear-out-prueba.py <carpeta-destino>
Toma 2 salas reales: una se abre (fechas movidas a hoy) y otra queda como proxima."""
import json, shutil, sys, pathlib, datetime
raiz = pathlib.Path(__file__).resolve().parents[2]
dest = pathlib.Path(sys.argv[1]); shutil.rmtree(dest, ignore_errors=True); (dest / "data").mkdir(parents=True)
hoy = datetime.date.today()
salas = json.load(open(raiz / "public/data/salas.json", encoding="utf8"))
piezas = json.load(open(raiz / "public/data/piezas.json", encoding="utf8"))
abierta, proxima = salas[0], salas[1]
abierta["abre"] = (hoy - datetime.timedelta(days=2)).isoformat(); abierta["cierra"] = (hoy + datetime.timedelta(days=5)).isoformat()
proxima["abre"] = (hoy + datetime.timedelta(days=5)).isoformat(); proxima["cierra"] = (hoy + datetime.timedelta(days=12)).isoformat()
json.dump([abierta, proxima], open(dest / "data/salas.json", "w", encoding="utf8"), ensure_ascii=False)
ids = set()
for s in (abierta, proxima):
    (dest / "rooms").mkdir(exist_ok=True)
    j = json.load(open(raiz / f"public/rooms/{s['id']}.json", encoding="utf8"))
    j["abre"], j["cierra"] = s["abre"], s["cierra"]
    json.dump(j, open(dest / f"rooms/{s['id']}.json", "w", encoding="utf8"), ensure_ascii=False)
    (dest / f"rooms/{s['id']}.html").write_text(f"<!doctype html><title>{s['id']}</title><h1>SALA REAL {s['id']}</h1>", encoding="utf8")
    ids |= {x["id"] for x in j["recorrido"]}
(dest / "pieces").mkdir()
for i in ids:
    shutil.copy(raiz / f"public/pieces/{i}.json", dest / f"pieces/{i}.json")
    (dest / f"pieces/{i}.html").write_text(f"<!doctype html><title>{i}</title><h1>PIEZA {i}</h1>", encoding="utf8")
json.dump([p for p in piezas if p["id"] in ids], open(dest / "data/piezas.json", "w", encoding="utf8"), ensure_ascii=False)
(dest / "coming-soon.html").write_text("<!doctype html><title>Coming soon</title><h1>COMING SOON PAGE</h1>", encoding="utf8")
(dest / "404.html").write_text("<!doctype html><title>404</title><h1>NOT FOUND PAGE</h1>", encoding="utf8")
print("abierta:", abierta["id"], "proxima:", proxima["id"], "piezas:", len(ids))
