"""Pruebas de las correcciones a mano de exportar.py.  Uso: .venv\\Scripts\\python.exe -m unittest test_exportar"""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import exportar


class Correccion(unittest.TestCase):
    def test_aplica_si_coincide_y_es_idempotente(self):
        o = {"ficha": {"en": {"dato_curioso": "viejo"}}}
        c = {"ruta": ["ficha", "en", "dato_curioso"], "antes": "viejo", "despues": "nuevo"}
        exportar.aplicar_correccion(o, c, "p")
        self.assertEqual(o["ficha"]["en"]["dato_curioso"], "nuevo")
        exportar.aplicar_correccion(o, c, "p")  # ya corregido: no falla
        self.assertEqual(o["ficha"]["en"]["dato_curioso"], "nuevo")

    def test_se_detiene_si_el_texto_cambio(self):
        o = {"ficha": {"en": {"dato_curioso": "otro texto"}}}
        with self.assertRaises(SystemExit):
            exportar.aplicar_correccion(o, {"ruta": ["ficha", "en", "dato_curioso"], "antes": "viejo", "despues": "nuevo"}, "p")

    def test_ruta_que_no_existe_da_mensaje_claro(self):
        o = {"capa": {"retos": [{"pregunta": {"en": "a"}}]}}
        for c in ({"ruta": ["capa", "retos", 1, "pregunta", "en"], "antes": "a", "despues": "b"},
                  {"ruta": ["capa", "nada"], "antes": "a", "despues": "b"},
                  {"ruta": ["capa", "retos", 0, "pregunta", "en"], "despues": "b"}):
            with self.assertRaises(SystemExit) as e:
                exportar.aplicar_correccion(o, c, "p")
            self.assertIn("correcciones.json", str(e.exception))
        o2 = {"capa": None}
        with self.assertRaises(SystemExit):
            exportar.aplicar_correccion(o2, {"ruta": ["capa", "retos"], "antes": "a", "despues": "b"}, "p")

    def test_premisas_con_antes_y_temas_que_no_existen(self):
        salas = [{"tema": {"id": "t1", "premisa_en": "Gestures and forms that turn"}}]
        exportar.corregir_premisas(salas, {"premisas_en": {"t1": {"antes": "Gestures and forms that turn", "despues": "Nueva"}}})
        self.assertEqual(salas[0]["tema"]["premisa_en"], "Nueva")
        salas = [{"tema": {"id": "t1", "premisa_en": "Ya la arregló otro"}}]
        with self.assertRaises(SystemExit):
            exportar.corregir_premisas(salas, {"premisas_en": {"t1": {"antes": "Gestures and forms that turn", "despues": "Nueva"}}})
        with self.assertRaises(SystemExit):
            exportar.corregir_premisas(salas, {"premisas_en": {"t9": {"antes": "x", "despues": "y"}}})

    def test_ensayo_en_seco_detiene_pieza_que_ya_no_se_exporta(self):
        with self.assertRaises(SystemExit):
            exportar.probar_correcciones_de_piezas({"p1": [{"ruta": ["x"], "antes": "a", "despues": "b"}]}, lambda sid: None)

    def test_cine_aplica_y_se_detiene_si_no_cuadra(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "cine.json").write_text(json.dumps([{"id": "f1", "descripcion": "texto feo"}]), encoding="utf-8")
            with mock.patch.object(exportar, "D", d):
                pelis = exportar.cine_corregido({"cine": [{"pelicula": "f1", "antes": "texto feo", "despues": "Texto limpio."}]})
                self.assertEqual(pelis[0]["descripcion"], "Texto limpio.")
                self.assertEqual(exportar.cine_corregido({})[0]["descripcion"], "texto feo")
                for c in ({"pelicula": "f9", "antes": "texto feo", "despues": "x"},   # la película ya salió
                          {"pelicula": "f1", "antes": "otro texto", "despues": "x"}):  # cine.py la limpió distinto
                    with self.assertRaises(SystemExit):
                        exportar.cine_corregido({"cine": [c]})
            with mock.patch.object(exportar, "D", d / "nada"):
                self.assertIsNone(exportar.cine_corregido({}))
                with self.assertRaises(SystemExit):
                    exportar.cine_corregido({"cine": [{"pelicula": "f1", "antes": "a", "despues": "b"}]})

    def test_main_no_borra_nada_si_una_correccion_de_cine_falla(self):
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            datos, exp, pub = t / "datos", t / "export", t / "public"
            datos.mkdir()
            (exp / "salas").mkdir(parents=True)
            (pub / "rooms").mkdir(parents=True)
            centinela = pub / "rooms" / "sala.json"
            centinela.write_text("{}", encoding="utf-8")
            (datos / "salas.jsonl").write_text(json.dumps({"id": "s", "tema": {"id": "t1"}}) + "\n", encoding="utf-8")
            (datos / "cine.json").write_text(json.dumps([{"id": "f1", "descripcion": "hoy"}]), encoding="utf-8")
            corr = t / "correcciones.json"
            corr.write_text(json.dumps({"cine": [{"pelicula": "f1", "antes": "ayer", "despues": "nueva"}]}), encoding="utf-8")
            with mock.patch.multiple(exportar, D=datos, EXP=exp, PUB=pub, CORRECCIONES=corr), \
                    mock.patch("sys.argv", ["exportar.py"]):
                with self.assertRaises(SystemExit):
                    exportar.main()
            self.assertTrue(centinela.exists())
            self.assertTrue((exp / "salas").exists())

    def test_main_no_borra_nada_si_una_correccion_falla(self):
        """El hallazgo de la revisión: antes se borraban export/ y public/ y DESPUÉS se detenía."""
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            datos, exp, pub = t / "datos", t / "export", t / "public"
            datos.mkdir()
            (exp / "salas").mkdir(parents=True)
            (pub / "rooms").mkdir(parents=True)
            centinela = pub / "rooms" / "sala.json"
            centinela.write_text("{}", encoding="utf-8")
            (datos / "salas.jsonl").write_text(json.dumps({"id": "s", "tema": {"id": "t1", "premisa_en": "hoy"}}) + "\n", encoding="utf-8")
            corr = t / "correcciones.json"
            corr.write_text(json.dumps({"premisas_en": {"t1": {"antes": "ayer", "despues": "nueva"}}}), encoding="utf-8")
            with mock.patch.multiple(exportar, D=datos, EXP=exp, PUB=pub, CORRECCIONES=corr), \
                    mock.patch("sys.argv", ["exportar.py"]):
                with self.assertRaises(SystemExit):
                    exportar.main()
            self.assertTrue(centinela.exists())
            self.assertTrue((exp / "salas").exists())


class RespuestasEnIngles(unittest.TestCase):
    """Las claves de los retos estaban solo en español: «book» no valía para «libro» (agente visitante, 5-nov)."""

    def test_suma_el_ingles_sin_repetir(self):
        mapa = {"libro": ["book", "open book"], "azul / blue": ["blue", "navy"]}
        self.assertEqual(exportar.con_ingles("libro", mapa), "libro / book / open book")
        self.assertEqual(exportar.con_ingles("azul / blue", mapa), "azul / blue / navy")
        self.assertEqual(exportar.con_ingles("perro", mapa), "perro")
        # Revisión de Codex: comparaba subcadenas y se perdía «blue».
        self.assertEqual(exportar.con_ingles("azul oscuro / dark blue", {"azul oscuro / dark blue": ["blue", "Dark Blue"]}),
                         "azul oscuro / dark blue / blue")

    def test_lee_el_mapa_y_descarta_lo_raro(self):
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            (d / "respuestas_en.json").write_text(json.dumps({"libro": ["book", "a/b", 3], "x": "no"}), encoding="utf-8")
            with mock.patch.object(exportar, "D", d):
                self.assertEqual(exportar.leer_respuestas_en(), {"libro": ["book"]})
            with mock.patch.object(exportar, "D", d / "nada"):
                self.assertEqual(exportar.leer_respuestas_en(), {})


class IdsEnIngles(unittest.TestCase):
    def test_slug_ingles(self):
        self.assertEqual(exportar.slug_ingles("The Table Is Set"), "the-table-is-set")
        self.assertEqual(exportar.slug_ingles("Real and Imagined Maps: Measuring Is Also Imagining"), "real-and-imagined-maps")
        self.assertEqual(exportar.slug_ingles("Dotted Print / manière criblée"), "dotted-print-maniere-criblee")
        self.assertEqual(exportar.slug_ingles("Łowicz wycinanki paper cutting"), "lowicz-wycinanki-paper-cutting")
        self.assertEqual(exportar.slug_ingles("Die Brücke & friends' prints"), "die-brucke-and-friends-prints")
        self.assertLessEqual(len(exportar.slug_ingles("word " * 40)), 60)

    def test_id_que_ya_salio_no_cambia_y_no_se_repite(self):
        with tempfile.TemporaryDirectory() as d:
            archivo = Path(d) / "ids_en.json"
            archivo.write_text(json.dumps({"rooms": {"la-mesa": "the-table-is-set"}, "styles": {}}), encoding="utf-8")
            with mock.patch.object(exportar, "IDS_EN", archivo):
                ids = exportar.IdsEnIngles()
                self.assertEqual(ids.de("rooms", "la-mesa", "A Totally New Title"), "the-table-is-set")
                self.assertEqual(ids.de("rooms", "otra-mesa", "The Table Is Set"), "the-table-is-set-2")
                self.assertEqual(ids.de("rooms", "sin-titulo", ""), "sin-titulo")
                # «the-table-is-set-2» no puede ser, y «la-mesa» (id viejo) tampoco: mandaría con 301 a otro lado.
                self.assertEqual(ids.de("rooms", "otra-mas", "La mesa"), "la-mesa-2")
                ids.guardar()
                guardado = json.loads(archivo.read_text(encoding="utf-8"))
                self.assertEqual(guardado["rooms"]["otra-mesa"], "the-table-is-set-2")



class OrdenPorTemporada(unittest.TestCase):
    """La temporada 2 (curar_nemotron.py) nunca mueve el calendario de la 1."""

    @staticmethod
    def sala(id_, tipo, temporada=None):
        s = {"id": id_, "tema": {"tipo": tipo}}
        if temporada:
            s["temporada"] = temporada
        return s

    def test_agregar_temporada_2_no_cambia_el_orden_de_la_1(self):
        t1 = [self.sala("a", "ciencia"), self.sala("b", "juego"), self.sala("c", "ciencia"), self.sala("d", "visual")]
        antes = [s["id"] for s in exportar.orden_salas(t1)]
        t2 = [self.sala("n1", "juego", 2), self.sala("n2", "ciencia", 2)]
        # La temporada 2 puede venir intercalada en el archivo: igual va al final.
        despues = [s["id"] for s in exportar.orden_salas([t2[0]] + t1 + [t2[1]])]
        self.assertEqual(despues[: len(antes)], antes)
        self.assertEqual(sorted(despues[len(antes):]), ["n1", "n2"])

    def test_temporada_2_tiene_calendario_propio_desde_su_inicio(self):
        inicio = exportar.date(2026, 11, 2)
        self.assertEqual(exportar.fechas_sala(0, 0, inicio), ("2026-11-09", "2026-12-07"))
        self.assertEqual(exportar.fechas_sala(400, 2, inicio), ("2026-11-23", "2026-12-21"))
        # La temporada 1 no cambia: misma cuenta de siempre.
        ab, ci = exportar.semanas(20)
        self.assertEqual(exportar.fechas_sala(20, None, inicio), ((inicio + exportar.timedelta(weeks=ab)).isoformat(), (inicio + exportar.timedelta(weeks=ci)).isoformat()))



class TituloRoto(unittest.TestCase):
    def test_usa_el_original_si_el_del_modelo_viene_roto(self):
        p = {"titulo": "Jar"}
        self.assertEqual(exportar.titulo_o_original("Jarra de barro", p), "Jarra de barro")
        self.assertEqual(exportar.titulo_o_original("x" * 141, p), "Jar")
        self.assertEqual(exportar.titulo_o_original("Consiste en ___PIECE_INTERPRETATION___", p), "Jar")
        self.assertEqual(exportar.titulo_o_original("", p), "Jar")


class FechasDeCambio(unittest.TestCase):
    def test_hash_estable_sin_importar_el_orden_de_claves(self):
        self.assertEqual(exportar.hash_item({"a": 1, "b": {"x": 1, "y": 2}}), exportar.hash_item({"b": {"y": 2, "x": 1}, "a": 1}))
        self.assertNotEqual(exportar.hash_item({"a": 1}), exportar.hash_item({"a": 2}))

    def test_hash_igual_conserva_fecha_y_distinto_pasa_a_hoy(self):
        previas = {"piezas": {"p1": {"hash": "h1", "fecha": "2026-11-01"}, "p2": {"hash": "h2", "fecha": "2026-11-02"}}, "estilos": {}}
        hashes = {"piezas": {"p1": "h1", "p2": "CAMBIO", "p3": "h3"}, "estilos": {"e1": "x"}}
        r = exportar.fechas_nuevas(previas, hashes, "2026-11-09", {})
        self.assertEqual(r["piezas"]["p1"], {"hash": "h1", "fecha": "2026-11-01"})
        self.assertEqual(r["piezas"]["p2"], {"hash": "CAMBIO", "fecha": "2026-11-09"})
        self.assertEqual(r["piezas"]["p3"], {"hash": "h3", "fecha": "2026-11-09"})  # nuevo
        self.assertEqual(r["estilos"]["e1"]["fecha"], "2026-11-09")

    def test_sin_registro_usa_la_semilla_y_si_falta_hoy(self):
        hashes = {"piezas": {"p1": "h1", "p2": "h2"}, "estilos": {}}
        r = exportar.fechas_nuevas(None, hashes, "2026-11-09", {"piezas": {"p1": "2026-11-03"}})
        self.assertEqual(r["piezas"]["p1"]["fecha"], "2026-11-03")
        self.assertEqual(r["piezas"]["p2"]["fecha"], "2026-11-09")

    def test_un_item_que_desaparece_sale_del_registro(self):
        previas = {"piezas": {"viejo": {"hash": "h", "fecha": "2026-11-01"}}, "estilos": {}}
        r = exportar.fechas_nuevas(previas, {"piezas": {}, "estilos": {}}, "2026-11-09", {})
        self.assertEqual(r["piezas"], {})

    def test_lee_la_primera_fecha_de_cada_archivo_del_git_log(self):
        salida = "2026-11-07\n\npublic/pieces/a.json\n\n2026-11-05\n\npublic/pieces/a.json\npublic/styles/b.json\n"
        self.assertEqual(exportar.parsear_git_log(salida), {"public/pieces/a.json": "2026-11-07", "public/styles/b.json": "2026-11-05"})


class EstilosMarkdown(unittest.TestCase):
    estilo = {"id": "s1", "nombre": {"en": "Flicker film", "es": "Cine flicker"}, "categoria": "Cine", "epoca": "1960s", "origen": "Conrad",
              "paleta": ["#000000", "#FFFFFF"], "en": {"resumen": "A non-narrative practice. More words here.", "vocabulario_visual": "white frames",
              "composicion": "", "textura_y_tecnica": "", "tipografia": "", "por_que_poco_usado": "", "errores_al_imitarlo": "", "ideas_hoy": ["idea one"]},
              "es": {"resumen": "Una practica.", "vocabulario_visual": "", "composicion": "", "textura_y_tecnica": "", "tipografia": "",
                     "por_que_poco_usado": "", "errores_al_imitarlo": "", "ideas_hoy": []},
              "prompt_en": "flicker", "palabras_prompt": ["16mm", "flicker"], "evitar_en_prompt": ["neon"], "referencias": ["Conrad, The Flicker"],
              "nota_cultural": "", "ejemplos": ["nasa-1"]}

    def test_empieza_con_encabezado_y_enlaza_ejemplos(self):
        md = exportar.md_estilo(self.estilo)
        self.assertTrue(md.startswith("# Flicker film\n"))
        for esperado in ("#000000", "A non-narrative practice.", "16mm, flicker", "neon", "Conrad, The Flicker", "/pieces/nasa-1", "Cine flicker"):
            self.assertIn(esperado, md)
        self.assertNotIn("Cultural note", md)  # vacio: no se escribe la seccion

    def test_llms_txt_de_estilos(self):
        idx = [{"id": "s1", "nombre": {"en": "Flicker film"}, "resumen": {"en": "A non-narrative practice. More words."}}]
        t = exportar.llms_estilos(idx)
        self.assertTrue(t.startswith("# "))
        self.assertIn("\n> ", t)
        self.assertIn("- [Flicker film](https://agentfieldtrip.com/styles/s1.md): A non-narrative practice.", t)


class FichaEnIngles(unittest.TestCase):
    """«Fotografía / imagen científica» y «Dominio público (NASA)» salían en español en la vista en inglés (9-nov)."""

    def test_tecnica_y_licencia_de_la_nasa_tienen_su_inglés(self):
        self.assertEqual(exportar.tecnica_en("Fotografía / imagen científica"), "Photograph / scientific image")
        self.assertEqual(exportar.licencia_en("Dominio público (NASA)"), "Public domain (NASA)")

    def test_lo_que_ya_viene_en_inglés_o_es_un_código_queda_igual(self):
        for t in ("etching", "ink, tempera, and gold on vellum", "cliché-verre", ""):
            self.assertEqual(exportar.tecnica_en(t), t)
        for lic in ("CC0-1.0", "CC BY 4.0", "Public domain", ""):
            self.assertEqual(exportar.licencia_en(lic), lic)

    def test_ningun_inglés_es_igual_al_español_que_traduce(self):
        for es, en in {**exportar.TECNICAS_EN, **exportar.LICENCIAS_EN}.items():
            self.assertNotEqual(es, en)
            self.assertTrue(en.isascii(), en)

    def test_markdown_de_la_pieza_usa_la_licencia_en_inglés(self):
        ficha = {"se_ve": "x", "como_mirarla": "x", "contexto": "x", "dato_curioso": "x", "preguntas": []}
        p = {"id": "nasa-1", "imagen_url": "https://x/i.jpg", "titulo": {"en": "Moon", "es": "Luna"}, "autor": "", "fecha": "", "cultura": "", "titulo_original": "Moon",
             "licencia": "Dominio público (NASA)", "licencia_en": "Public domain (NASA)", "licencia_url": "https://x", "credito": "NASA",
             "url_original": "https://x", "ficha": {"en": ficha, "es": ficha}, "certeza": "alta", "escrita_por": "m", "capa": None}
        md = exportar.md_pieza(p)
        self.assertIn("License: Public domain (NASA)", md)
        self.assertNotIn("Dominio público", md)


if __name__ == "__main__":
    unittest.main()


class TipoDeReto(unittest.TestCase):
    """T3 (Fable, 9-nov): un reto es «lectura» si su respuesta sale de la ficha o las voces, y «mirada» si no."""

    FICHA = {"en": {"titulo": "Red Boat", "se_ve": "A red boat on calm water with two sails.", "contexto": "", "como_mirarla": "",
                    "dato_curioso": "", "preguntas": []},
             "es": {"titulo": "Barco rojo", "se_ve": "Un barco rojo sobre agua tranquila.", "contexto": "", "como_mirarla": "",
                    "dato_curioso": "", "preguntas": []}}

    def tipo(self, resp, en=None, voces=None):
        return exportar.tipo_de_reto(resp, en or {}, self.FICHA, voces or [])

    def test_lectura_si_todas_las_palabras_estan_en_la_ficha(self):
        self.assertEqual(self.tipo("barco rojo"), "lectura")
        self.assertEqual(self.tipo("Agua Tranquila"), "lectura")  # sin acentos ni mayúsculas

    def test_mirada_si_falta_una_palabra(self):
        self.assertEqual(self.tipo("barco azul"), "mirada")
        self.assertEqual(self.tipo("gaviota"), "mirada")

    def test_traducciones_y_alternativas_cuentan(self):
        self.assertEqual(self.tipo("gaviota / boat"), "lectura")
        self.assertEqual(self.tipo("bote", {"bote": ["red boat"]}), "lectura")
        self.assertEqual(self.tipo("bote", {"bote": ["canoe"]}), "mirada")

    def test_numeros_en_palabra_y_digito_son_lo_mismo(self):
        self.assertEqual(self.tipo("2"), "lectura")  # «two sails»
        self.assertEqual(self.tipo("tres"), "mirada")

    def test_las_voces_cuentan_y_las_palabras_vacias_no(self):
        self.assertEqual(self.tipo("faro", voces=[{"guia": "g", "en": "A lighthouse far away", "es": "Un faro"}]), "lectura")
        self.assertEqual(self.tipo("el de la"), "mirada")  # sin palabras de contenido no se prueba nada: se mira

    def test_marca_los_retos_sin_publicar_la_respuesta(self):
        capa = {"voces": [], "retos": [{"pregunta": {"en": "q", "es": "q"}, "pista": {"en": "h", "es": "h"}},
                                       {"pregunta": {"en": "q2", "es": "q2"}, "pista": {"en": "h", "es": "h"}}], "conexiones": []}
        exportar.marcar_tipos(capa, ["barco", "gaviota"], {}, self.FICHA)
        self.assertEqual([r["tipo"] for r in capa["retos"]], ["lectura", "mirada"])
        self.assertNotIn("respuesta", json.dumps(capa))
        exportar.marcar_tipos(None, [], {}, self.FICHA)  # sin capa: no falla
