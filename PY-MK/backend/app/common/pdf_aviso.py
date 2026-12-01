"""Aviso para los PDF que se calculan con datos de los conectores simulados.

`simulate_connector_test()` devuelve ejemplos fijos. Un PDF sale de la
plataforma y puede llegar a un cliente: el aviso tiene que ir dentro, y en
todas las páginas. Se retira cuando los conectores contacten equipos reales.
"""
from __future__ import annotations

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph

TITULO = "DATOS SIMULADOS"
PIE = "DATOS SIMULADOS - No es una evaluación real. No entregar al cliente."
_COLOR = colors.HexColor("#b91c1c")


def aviso_simulado() -> Paragraph:
    return Paragraph(
        f"<b>{TITULO}.</b> Este documento usa consolas y eventos de ejemplo: los conectores todavía no contactan "
        "equipos reales. No es una evaluación y no debe entregarse al cliente.",
        ParagraphStyle(
            "aviso_simulado", fontName="Helvetica", fontSize=9, leading=12, textColor=_COLOR,
            borderColor=_COLOR, borderWidth=1, borderPadding=6, spaceBefore=14, spaceAfter=14,
        ),
    )


def pie_simulado(canvas, doc) -> None:
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 8)
    canvas.setFillColor(_COLOR)
    canvas.drawCentredString(doc.pagesize[0] / 2, 8 * mm, PIE)
    canvas.restoreState()
