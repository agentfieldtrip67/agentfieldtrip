"""Pruebas sin red de las funciones de verificar_en_vivo.py.

Uso:  python -m unittest herramientas/test_verificar_en_vivo.py   (desde la raíz del proyecto)
"""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verificar_en_vivo as v  # noqa: E402


class FinDelPlan(unittest.TestCase):
    # 22-nov: LO-QUE-TE-TOCA decía 22-feb cuando la portada en vivo ya decía 8-mar.
    def test_lee_la_segunda_fecha(self):
        html = '<meta name="rotacion" content="2026-11-16 2027-03-08" data-semana="2026-11-23" />'
        self.assertEqual(v._fin_plan(html), date(2027, 3, 8))

    def test_orden_de_atributos_distinto(self):
        html = '<meta data-semana="2026-11-23" content="2026-11-16 2027-03-08" name="rotacion">'
        self.assertEqual(v._fin_plan(html), date(2027, 3, 8))

    def test_otra_meta_con_fechas_no_cuenta(self):
        self.assertIsNone(v._fin_plan('<meta name="description" content="2026-11-16 2027-03-08">'))

    def test_sin_meta(self):
        self.assertIsNone(v._fin_plan("<html><head></head></html>"))

    def test_fecha_en_espanol_como_en_los_documentos(self):
        self.assertEqual(v._fecha_es(date(2027, 3, 8)), "8-mar-2027")
        self.assertEqual(v._fecha_es(date(2027, 12, 1)), "1-dic-2027")

    def test_umbral_igual_al_del_canario(self):
        canario = (Path(__file__).resolve().parents[1] / "worker" / "canario.ts").read_text(encoding="utf-8")
        self.assertIn(f"UMBRAL_PLAN_DIAS = {v.UMBRAL_PLAN_DIAS};", canario)


class Canonico(unittest.TestCase):
    def test_href_antes_de_rel(self):
        self.assertEqual(v._canonico('<link href="https://agentfieldtrip.com/loaner" rel="canonical">'),
                         "https://agentfieldtrip.com/loaner")

    def test_sin_canonico(self):
        self.assertEqual(v._canonico('<link rel="stylesheet" href="/a.css">'), "")


if __name__ == "__main__":
    unittest.main()
