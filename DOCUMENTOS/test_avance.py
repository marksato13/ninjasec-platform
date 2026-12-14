"""Pruebas del contrato de los checklists. Ejecutar desde la raíz con unittest."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from actualizar_avance import modules, parse, percent


class ProgressTests(unittest.TestCase):
    def test_only_owner_and_first_cell_count(self):
        text = """| ~~`12-P-01`~~ | Cerrado |
| 12-P-02 | ~~API~~ Falta interfaz. Ver 12-P-01 |
| 03-P-02 | Otro módulo |
```text
| 12-P-03 | Ejemplo |
```
### 12-P-04 · Evidencia de prueba"""
        self.assertEqual(parse(12, text), {"01": True, "02": False})

    def test_partial_is_open(self):
        phases = "## ✅ P1 — Lista\n## 🟡 P2 — Parcial\n## ⏳ P3 — Pendiente"
        self.assertEqual(parse(25, phases), {"P1": True, "P2": False, "P3": False})
        self.assertEqual(percent(2, 3), "66,7 %")

    def test_reject_duplicate_and_malformed(self):
        for text in ("| 01-P-01 | A |\n| ~~01-P-01~~ | B |", "| ~~01-P-01 | A |", ""):
            with self.assertRaises(ValueError):
                parse(1, text)

    def test_reject_gap_or_unknown_state_in_phase(self):
        for last in ("## ⏳ P3 — Otro", "## ❓ P2 — Sin indicar"):
            with self.assertRaises(ValueError):
                parse(32, "## ✅ P1 — Base\n" + last)

    def test_require_paired_checklists(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "PLANIFICACION").mkdir()
            (root / "PLANIFICACION" / "01-TEST.md").touch()
            with self.assertRaisesRegex(ValueError, "pares"):
                modules(root)
