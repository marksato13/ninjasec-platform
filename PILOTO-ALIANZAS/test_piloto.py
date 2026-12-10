"""Pruebas de visibilidad del piloto con datos sintéticos."""

import unittest

from piloto import view


class PilotVisibilityTest(unittest.TestCase):
    def test_wimiline_accede_a_dos_proyectos(self):
        self.assertEqual(view("wimiline", "A")["project"], "A")
        self.assertEqual(view("wimiline", "B")["project"], "B")
        self.assertCountEqual(view("wimiline", "A")["deliveries"], ["Anexo privado A", "Entrega compartida A"])
        self.assertEqual(len(view("wimiline", "B")["deliveries"]), 1)

    def test_qa_ve_solo_entrega_comun_en_a(self):
        qa_deliveries = view("qa", "A")["deliveries"]
        self.assertEqual(qa_deliveries, ["Entrega compartida A"])
        self.assertIn(qa_deliveries[0], view("wimiline", "A")["deliveries"])

    def test_membresias_no_conceden_acceso_a_otros_proyectos(self):
        for actor, project in (("qa", "B"), ("externo", "A"), ("externo", "B")):
            with self.subTest(actor=actor, project=project):
                with self.assertRaises(PermissionError):
                    view(actor, project)

    def test_finanzas_ve_las_liquidaciones_que_los_aliados_ven_por_separado(self):
        expectations = {
            "A": {"wimiline": ("WIMILINE", 90_000), "qa": ("Aliada QA", 25_000)},
            "B": {"wimiline": ("WIMILINE", 48_000)},
        }
        for project, partners in expectations.items():
            with self.subTest(project=project):
                finance = view("finanzas", project)
                self.assertEqual(finance["project"], project)
                rows = finance["settlements"]
                self.assertCountEqual(
                    [(row["partner"], row["amount_minor"]) for row in rows],
                    partners.values(),
                )
                for actor, (partner, _) in partners.items():
                    own = view(actor, project)["settlements"]
                    self.assertEqual(own, [row for row in rows if row["partner"] == partner])
                for row in rows:
                    self.assertIsInstance(row["concept"], str)
                    self.assertTrue(row["concept"])
                    self.assertIs(type(row["amount_minor"]), int)
                    self.assertEqual(row["currency"], "PEN")


if __name__ == "__main__":
    unittest.main()
