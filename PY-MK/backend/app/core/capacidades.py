"""Permisos finos: algo concreto dentro de un módulo, más allá del rol (37-P).

Cada uno lo comprueba su ruta con `require_capacidad`. Para añadir uno: una entrada
aquí y la dependencia en las rutas que debe abrir.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Capacidad:
    code: str
    label: str
    description: str
    module: str
    # Quién lo tiene sin que nadie se lo dé.
    por_defecto: tuple[str, ...]
    # A quién se le puede dar o quitar. El super_admin lo tiene siempre.
    asignable_a: tuple[str, ...]


CAPACIDADES: tuple[Capacidad, ...] = (
    Capacidad(
        "training.instructor", "Instructor de rutas",
        "Ver el avance del equipo, editar rutas y módulos, asignar rutas, validar avances y atender pedidos "
        "de acceso al repositorio.",
        "training", ("admin",), ("admin", "collaborator"),
    ),
    Capacidad(
        "training.verify_certifications", "Validar certificaciones",
        "Validar o rechazar certificaciones de carnalitos de su organización.",
        "training", (), ("admin",),
    ),
    Capacidad(
        "projects.view_budget", "Ver importes de proyectos",
        "Consultar el presupuesto de proyectos a los que ya tiene acceso.",
        "projects", ("admin",), ("admin", "collaborator"),
    ),
    Capacidad(
        "projects.alliance_finances", "Gestionar finanzas de alianzas",
        "Ver liquidaciones y repartos de proyectos gestionados. Requiere acceso a importes "
        "y, para registrar o confirmar, edición de proyectos.",
        "projects", ("admin",), ("admin",),
    ),
    Capacidad(
        "quotes.review", "Revisar cotizaciones por monto",
        "Aprobar o devolver borradores de otras personas cuando superen el tope de su moneda. "
        "Requiere edición de cotizaciones.",
        "quotes", (), ("admin",),
    ),
    Capacidad(
        "reports.export", "Exportar reportes consolidados",
        "Descargar los reportes consolidados en PDF y XLSX.",
        "reports", ("admin",), ("admin",),
    ),
)

POR_CODIGO = {c.code: c for c in CAPACIDADES}
