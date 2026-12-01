"""Los PDF calculados con conectores simulados lo dicen en todas sus páginas."""
import base64
import re
import zlib
from types import SimpleNamespace

from app.modules.hardening.services.hardening_pdf import generate_hardening_pdf
from app.modules.health_score.services.soc_report_pdf import generate_soc_report_pdf


def _paginas(pdf: bytes) -> list[str]:
    """Texto de cada página. ReportLab comprime (ASCII85 + Flate) y parte las cadenas en trozos."""
    assert pdf.startswith(b"%PDF-")
    textos = []
    for cuerpo in re.findall(rb"stream\r?\n(.*?)endstream", pdf, re.S):
        datos = zlib.decompress(base64.a85decode(b"<~" + cuerpo.strip(), adobe=True))
        textos.append("".join(re.findall(r"\((.*?)(?<!\\)\) Tj", datos.decode("latin-1"))))
    assert len(textos) == len(re.findall(rb"/Type /Page\b", pdf))
    return textos


def _evaluacion(n: int, evidencia: str = "Evidencia") -> dict:
    return {"rule": SimpleNamespace(code=f"HR-{n}", title="Regla", category="Red"), "result": "pass", "evidence": evidencia}


def _resumen(passed: int) -> dict:
    return {"total": 1, "passed": passed, "failed": 0, "manual": 1, "not_applicable": 0, "compliance_percent": 100.0 if passed else 0.0}


def _salud(nombre: str = "Cliente", filas: int = 2) -> dict:
    return {
        "client_name": nombre, "score": 72, "label": "Con observaciones", "narrative": "Texto",
        "breakdown": [{"category": f"Categoria {i}", "count": 1, "deduction": 5} for i in range(filas)],
    }


def test_hardening_avisa_en_todas_las_paginas():
    paginas = _paginas(generate_hardening_pdf("Cliente", [_evaluacion(i) for i in range(120)], _resumen(1)))
    assert len(paginas) > 1
    assert all("DATOS SIMULADOS - No es una" in p for p in paginas)
    assert "DATOS SIMULADOS." in paginas[0]


def test_informe_soc_avisa_en_todas_las_paginas():
    paginas = _paginas(generate_soc_report_pdf(_salud(filas=80)))
    assert len(paginas) > 1
    assert all("DATOS SIMULADOS - No es una" in p for p in paginas)
    assert "DATOS SIMULADOS." in paginas[0]


def test_hardening_sin_reglas_verificables_no_dice_cero_por_ciento():
    texto = _paginas(generate_hardening_pdf("Cliente", [_evaluacion(1)], _resumen(0)))[0]
    assert "Sin reglas verificables" in texto
    assert "0.0%" not in texto


def test_nombres_con_caracteres_de_marcado_no_rompen_el_pdf():
    nombre = "Perez & Hijos <b>"
    hardening = _paginas(generate_hardening_pdf(nombre, [_evaluacion(1, "FW <i> & red")], _resumen(1)))[0]
    assert nombre in hardening
    assert "FW <i> & red" in hardening
    assert nombre in _paginas(generate_soc_report_pdf(_salud(nombre)))[0]
