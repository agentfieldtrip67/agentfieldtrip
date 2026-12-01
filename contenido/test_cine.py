import unittest
import cine


class T(unittest.TestCase):
    def test_licencia(self):
        self.assertEqual(cine.licencia("http://creativecommons.org/licenses/publicdomain/zero/1.0/")[0], "CC0-1.0")
        self.assertEqual(cine.licencia("https://creativecommons.org/publicdomain/mark/1.0/")[0], "Public Domain Mark")
        self.assertIsNone(cine.licencia("http://creativecommons.org/licenses/publicdomain/"))
        self.assertIsNone(cine.licencia("https://creativecommons.org/licenses/by/4.0/"))
        self.assertIsNone(cine.licencia(""))

    def test_terceros(self):
        self.assertTrue(cine.derechos_de_terceros({"title": "x", "description": "Footage courtesy of ABC"}))
        self.assertTrue(cine.derechos_de_terceros({"title": "© X"}))
        self.assertFalse(cine.derechos_de_terceros({"title": "Moonwalk", "description": "NASA film"}))

    def test_texto(self):
        self.assertEqual(cine.limpiar(["<p>Hola&amp; <b>mundo</b></p>"]), "Hola& mundo")
        self.assertLessEqual(len(cine.recortar("palabra " * 200)), 600)

    def test_id(self):
        self.assertEqual(cine.slug("gov.ntis.ava18185vnb1"), "gov-ntis-ava18185vnb1")

    # --- limpieza de texto administrativo (casos reales de datos/cine.json) ---
    def L(self, titulo, desc):
        return cine.limpiar_descripcion(desc, titulo)

    def test_arc_con_cadena_de_agencias_antes_del_titulo(self):
        d = ("Department of Defense. Department of the Army. Office of the Chief Signal Officer. (09/18/1947 - 02/28/1964) "
             "ARC Identifier 25045 / Local Identifier 111-H-1545 1916 War As It Really Is - Reel 1 7 Reels. "
             "Reel 1 shows aerial views of the harbor at Salonica, Greece. DVD Copied by Thomas Gideon.")
        self.assertEqual(self.L("War As It Really Is - Reel 1", d),
                         "Reel 1 shows aerial views of the harbor at Salonica, Greece.")

    def test_arc_con_titulo_y_agencia_despues(self):
        d = ("National Archives and Records Administration - ARC Identifier 37950 / Local Identifier 170.110 - Mission Mind Control - "
             "Department of Justice. Drug Enforcement Administration. (07/01/1973 - ). Uncovering government agencies that "
             "secretly tested the effects of LSD on humans. DVD copied by IASL Master Scanner Timothy Vollmer.")
        self.assertEqual(self.L("Mission Mind Control", d),
                         "Uncovering government agencies that secretly tested the effects of LSD on humans.")

    def test_arc_y_li_al_final(self):
        d = ("National Archives - Apartheid in South Africa - National Security Council. Central Intelligence Agency. "
             "(09/18/1947 - 12/04/1981). - This film explores South Africa's apartheid policy. "
             "- DVD Copied by IASL Scanner Justin Grimes. - ARC 649353 / LI 263.1772")
        self.assertEqual(self.L("Apartheid in South Africa", d), "This film explores South Africa's apartheid policy.")

    def test_arc_tras_el_titulo(self):
        d = ("Department of the Treasury. U.S. Secret Service. (1943 - 2003) ARC Identifier 13254 / Local Identifier 87.41 "
             "1963 Murder of Lee Harvey Oswald, 11/24/1963 Shooting of Lee Harvey Oswald by Jack Ruby. DVD Copied by Thomas Gideon.")
        self.assertEqual(self.L("Murder of Lee Harvey Oswald, 11/24/1963", d), "Shooting of Lee Harvey Oswald by Jack Ruby.")

    def test_serie_video_y_procedencia(self):
        d = ("Department of the Navy Video 145 Battle of Midway From the Pare Lorentz Center at the Franklin D. Roosevelt "
             "Presidential Library and Museum. Midway was the turning battle in the Pacific.")
        self.assertEqual(self.L("Battle of Midway", d), "Midway was the turning battle in the Pacific.")

    def test_dod_pin_y_descripcion(self):
        self.assertEqual(self.L("COMMUNICATIONS CABLE-PIC - COLOR CODE",
                                "Department of Defense - Description: SHOWS HOW TO PAIR CONDUCTING WIRES. - PIN 27936"),
                         "SHOWS HOW TO PAIR CONDUCTING WIRES.")
        self.assertEqual(self.L("HEAT STRESS", "Department of Defense PIN 614692 HEAT STRESS PRODUCTION EMPHASIZES HEAT STRESS."),
                         "PRODUCTION EMPHASIZES HEAT STRESS.")

    def test_doe_tf_dominio_y_dvd(self):
        d = ("Department of Energy TF 0800000 doe.gov Nuclear Test Film - Nuclear Testing Review DVD Copied by The Department "
             "of Energy, in cooperation with the Department of Defense, declassified a series of historical films.")
        self.assertEqual(self.L("Nuclear Test Film - Nuclear Testing Review", d),
                         "The Department of Energy, in cooperation with the Department of Defense, declassified a series of historical films.")

    def test_financiamiento_y_serie(self):
        d = ("Alaska Cooperative Extension Service Video FNH-01282 Assembling a Can Sealer Preserving Alaska's Bounty. "
             "Supported by U.S. Department of Agriculture special project 2005-45066-03294 for $318,075 and related grants "
             "2004-45066-03027 ($256,671) and 2006-45066-03533 ($314,582). This DVD provides a thorough overview of canning.")
        self.assertEqual(self.L("Assembling a Can Sealer", d), "This DVD provides a thorough overview of canning.")

    def test_url_y_permisos(self):
        d = ("International Road Federation Video VH-23 Common Maintenance Problems and Causes Visit the International Road "
             "Federation at http://www.irfnews.org/ - Noncommercial Use Only - Published with Permission - This presentation "
             "for road maintenance foremen covers the causes of common pavement problems.")
        self.assertEqual(self.L("Common Maintenance Problems and Causes", d),
                         "This presentation for road maintenance foremen covers the causes of common pavement problems.")
        d = ("American Law Institute Product 5317 ALI Audiovisual History - Herbert Wechsler (Part 1) For noncommercial use only. "
             "Posted with the permission of the American Law Institute (http://www.ali.org/). The interview was videotaped in 1989.")
        self.assertEqual(self.L("ALI Audiovisual History - Herbert Wechsler (Part 1)", d), "The interview was videotaped in 1989.")

    def test_dvd_copied_by_con_anio(self):
        d = "U.S. Department of Agriculture usda.gov Equine Infectious Anemia: A Status Report 1996 DVD Copied by The equine infectious anemia virus is a retrovirus."
        self.assertEqual(self.L("Equine Infectious Anemia: A Status Report", d), "The equine infectious anemia virus is a retrovirus.")

    def test_descripcion_normal_no_se_toca(self):
        d = "Showcases the beautiful birds, mammals and scenery of New Mexico's Bosque del Apache refuge. Tens of thousands of birds migrate here."
        self.assertEqual(self.L("Birds of the Bosque", d), d)
        d = "Explains the Department of Energy program. The title Battle of Midway is mentioned: Battle of Midway ends."
        self.assertEqual(self.L("Battle of Midway", d), d)

    def test_titulo_mencionado_en_la_sinopsis_no_corta(self):
        # Caso real tras la 1.ª pasada: la sinopsis empieza con una palabra y luego aparece el título.
        d = "Chemical weed control is justified by the cost of weeds to livestock and agriculture."
        self.assertEqual(self.L("Weed Control", d), d)
        d = "TO INCREASE MOBILE CRANE SAFETY AWARENESS"
        self.assertEqual(self.L("MOBILE CRANE SAFETY", d), d)

    def test_respaldo_titulo_si_solo_queda_credito(self):
        d = "U.S. Department of Agriculture An Extension Service Picture Under the 4-H Flag Directed by Raymond Evans"
        self.assertEqual(self.L("Under the 4-H Flag - Part 1 of 4", d), "Under the 4-H Flag - Part 1 of 4")

    def test_idempotente(self):
        d = ("Department of the Navy Video 145 Battle of Midway From the Pare Lorentz Center at the Franklin D. Roosevelt "
             "Presidential Library and Museum. Midway was the turning battle in the Pacific.")
        una = self.L("Battle of Midway", d)
        self.assertEqual(self.L("Battle of Midway", una), una)

    def test_respaldo_si_queda_vacio(self):
        # Solo administrativo: el respaldo es el título (nunca el texto administrativo, nunca vacío).
        self.assertEqual(self.L("Some Film", "National Archives - ARC Identifier 123 / Local Identifier 111-H-1"), "Some Film")
        self.assertEqual(self.L("Some Film", ""), "Some Film")

    def test_ficha_usa_la_limpieza(self):
        doc = {"identifier": "gov.x", "title": "Battle of Midway", "year": "1942",
               "description": "Department of the Navy Video 145 Battle of Midway Midway was the turning battle."}
        f = cine.ficha(doc, ("CC0-1.0", "u"))
        self.assertEqual(f["descripcion"], "Midway was the turning battle.")

    # --- regla de licencias: frases de uso no comercial / permiso de terceros se evalúan sobre la descripción ORIGINAL ---
    def test_terceros_noncommercial_y_permisos(self):
        frases = [
            "Visit the IRF - Noncommercial Use Only - Published with Permission - road maintenance",
            "For noncommercial use only. Posted with the permission of the American Law Institute",
            "A non-commercial film", "Provided by the X Foundation. Reproduced with permission of Y.",
            "Permission is granted to duplicate this tape for educational use", "Uploaded with permission.",
            "Film courtesy of the Smith family", "Used by permission of the author",
        ]
        for fr in frases:
            self.assertTrue(cine.derechos_de_terceros({"title": "x", "description": fr}), fr)
        self.assertFalse(cine.derechos_de_terceros({"title": "Moonwalk", "description": "The commercial airline industry grew."}))

    def test_ficha_conserva_la_original_para_decidir(self):
        # la decisión de licencia se toma con el original, no con la sinopsis ya limpia
        doc = {"identifier": "x", "title": "Road", "description": "IRF Video VH-23 Road - Noncommercial Use Only - Published with Permission - Pavement problems explained."}
        self.assertTrue(cine.derechos_de_terceros(doc))
        self.assertNotIn("Noncommercial", cine.limpiar_descripcion(cine.limpiar(doc["description"]), "Road"))

    # --- recortes de sinopsis real que NO deben ocurrir ---
    def test_no_borra_rango_de_anios_de_la_sinopsis(self):
        d = "The film follows the Lend-Lease program (1941 - 1945) and the aid sent to allied nations during the war."
        self.assertEqual(self.L("Lend-Lease", d), d)

    def test_no_borra_anio_inicial_de_la_sinopsis(self):
        d = "1945 was the year the war ended, and this film shows how soldiers came home."
        self.assertEqual(self.L("Coming Home", d), d)

    def test_no_borra_mp40_en_la_sinopsis(self):
        d = "The film shows the captured German MP40 and MP 44 during field tests by the Army."
        self.assertEqual(self.L("Captured Weapons", d), d)

    def test_no_borra_procedencia_en_medio_de_la_sinopsis(self):
        d = "Universal Newsreel covers the inauguration of the new president and the parade."
        self.assertEqual(self.L("Inauguration", d), d)

    def test_no_borra_part_inicial_de_la_sinopsis(self):
        d = "Part 2 of the storm documentary shows how the hurricane crossed the coast."
        self.assertEqual(self.L("Storm", d), d)

    def test_no_corta_titulo_seguido_de_verbo(self):
        d = ("From the Pare Lorentz Center at the Franklin D. Roosevelt Presidential Library and Museum. "
             "The Plow That Broke the Plains (1936) is a short documentary film.")
        self.assertEqual(self.L("The Plow That Broke the Plains", d), "The Plow That Broke the Plains (1936) is a short documentary film.")

    def test_no_pierde_letra_inicial(self):
        d = "The Plow That Broke the Plains is a short documentary about the Dust Bowl."
        self.assertEqual(self.L("Plow", d), d)
        d = "This short Depression-era film explains the work of the agency."
        self.assertEqual(self.L("Depression", d), d)
        d = "Hanging an Ax, Sharpening. USDA Forest Service shows how to sharpen tools."
        self.assertEqual(self.L("Hanging an Ax", d), d)

    # --- Biblioteca FDR (6-nov): restos que quedaban en ~15 fichas ---
    def test_fdr_quita_credito_donado_y_procedencia(self):
        d = ("FDR Presidential Library Video 197 Eleanor Roosevelt in Morocco Eleanor Roosevelt in Morocco Source unknown "
             "5 mins. (113 ft), silent, color, 16mm Eleanor Roosevelt attends a reception in Morocco during her trip, March 1957. "
             "Donated by Eleanor Roosevelt MP63-8:5 Archival footage from the FDR Presidential Library.")
        self.assertEqual(self.L("Eleanor Roosevelt in Morocco", d),
                         "Eleanor Roosevelt attends a reception in Morocco during her trip, March 1957.")

    def test_fdr_rollo_partido_y_titulo_con_numero(self):
        d = ("FDR Presidential Library Video 305 FDR Inaugural, 1933 - 1 FDR - Inaugural, 1933 Universal out-take 661 x 2 "
             "7 mins. (256ft), sound, b & w, 16mm Excerpts from President Roosevelt's first inaugural address, March 4, 1933. "
             "Received from NARS MP80-1 . Archival footage from the FDR Presidential Library Public Domain.")
        self.assertEqual(self.L("FDR Inaugural, 1933 - 1", d),
                         "Excerpts from President Roosevelt's first inaugural address, March 4, 1933.")
        d = ("FDR Presidential Library Video 254 FDR Compilation 1 From the Pare Lorentz Center at the Franklin D. Roosevelt "
             "Presidential Library and Museum. NLR 201 30-4 NRL 201-401-1-2 NLR 201-2594 -228 Assorted footage pertaining to "
             "selling war bonds.")
        self.assertEqual(self.L("FDR Compilation 1", d), "Assorted footage pertaining to selling war bonds.")

    def test_capital_perdida_de_wikipedia(self):
        d = ("FDR Presidential Library Video 352 The River From IMDB: his short Depression-era documentary describes "
             "the importance of the Mississippi River.")
        self.assertEqual(self.L("The River", d),
                         "This short Depression-era documentary describes the importance of the Mississippi River.")

    def test_capital_perdida_the_y_sueltos_fdr(self):
        d = ("FDR Presidential Library Video 352 The Plow that Broke the Plains From the Wikipedia. he Plow That Broke "
             "the Plains (1936) is a short documentary film.")
        self.assertEqual(self.L("The Plow that Broke the Plains", d), "The Plow That Broke the Plains (1936) is a short documentary film.")
        d = ("FDR Presidential Library Video 231 Cairo and Teheran Conference From the Pare Lorentz Center at the Franklin D. "
             "Roosevelt Presidential Library and Museum. 14 mins. (340 ft), silent, b and w, titles, 16mm FDR meets Churchill "
             "and Stalin at the conference. From President Roosevelt's collection. Archival footage from the FDR Presidential Library.")
        self.assertEqual(self.L("Cairo and Teheran Conference", d), "FDR meets Churchill and Stalin at the conference.")
        d = ("FDR Presidential Library Video 277 FDR 1932 Campaign and Election Fox Movietone Newsreel FDR 1932 Campaign and "
             "Election with sound FDR in Boston and then in NYC wins the election.")
        self.assertEqual(self.L("FDR 1932 Campaign and Election", d), "FDR in Boston and then in NYC wins the election.")

    def test_reglas_fdr_no_tocan_otras_fichas(self):
        d = "A history of the park. The bear was Donated by the Capitan Women's Club to the Forest Service in 1950 as a gift"
        self.assertEqual(self.L("Smokey", d), d)
        d = "his short film is unusual because it starts in lowercase and has no catalog header at all."
        self.assertEqual(self.L("Unrelated", d), d)

    def test_no_corta_jr_ni_titulo_que_sale_una_vez(self):
        d = ("FDR Presidential Library Video 1 Henry Morgenthau Henry Morgenthau Jr. urges Americans to buy War Bonds. "
             "Archival footage from the FDR Presidential Library.")
        self.assertEqual(self.L("Henry Morgenthau", d), "Henry Morgenthau Jr. urges Americans to buy War Bonds.")

    def test_nlr_no_se_come_un_rango_de_anios(self):
        d = ("FDR Presidential Library Video 9 Floods From the Pare Lorentz Center at the Franklin D. Roosevelt Presidential "
             "Library and Museum. NLR 201 1936-37 river floods covered the valley for weeks.")
        self.assertIn("1936-37 river floods", self.L("Floods", d))

    def test_titulo_repetido_solo_si_sigue_mayuscula(self):
        d = ("National Wildfire Coordinating Group NFES 2712 The New Generation Fire Shelter The new generation fire shelter "
             "offers improved protection from radiant and convective heat.")
        self.assertEqual(self.L("The New Generation Fire Shelter", d),
                         "The new generation fire shelter offers improved protection from radiant and convective heat.")


if __name__ == "__main__":
    unittest.main()
