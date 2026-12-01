import base64, json, requests, sys
from apis import meta_responder, baseten_chat, GASTO
esq = {"type":"object","additionalProperties":False,"required":["ok","que_ves"],"properties":{"ok":{"type":"boolean"},"que_ves":{"type":"string"}}}
img = requests.get("https://openaccess-cdn.clevelandart.org/1916.1003/1916.1003_web.jpg", timeout=30, headers={"User-Agent":"museo-agentes/0.1"})
print("img", img.status_code, len(img.content))
url = "data:image/jpeg;base64," + base64.b64encode(img.content).decode()
for modelo in ("muse-spark-1.3", "muse-wonder-1.0"):
    cuerpo = {"model": modelo, "reasoning": {"effort": "low"}, "max_output_tokens": 600, "store": False,
      "text": {"format": {"type": "json_schema", "name": "humo", "strict": True, "schema": esq}},
      "input": [{"type":"message","role":"user","content":[{"type":"input_text","text":"Describe en una frase qué ves."},{"type":"input_image","image_url":url}]}]}
    try:
        print(modelo, meta_responder("humo", cuerpo))
    except Exception as e:
        print(modelo, "ERROR", e)
try:
    print("baseten", baseten_chat("humo", [{"role":"user","content":'Responde solo este JSON: {"ok": true}'}], max_tokens=300)[:200])
except Exception as e:
    print("baseten ERROR", e)
print(GASTO.resumen())
