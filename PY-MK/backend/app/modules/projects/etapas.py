"""Las etapas de UN proyecto: las de su línea, con lo que el admin cambió encima.

Se usa desde el seguimiento (lo que ve el cliente) y desde el plan (el aviso de cambio de
etapa), para que las dos partes nombren la etapa igual.
"""

from __future__ import annotations

from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import fases
from app.db.models.project import Project
from app.db.models.project_phase import ProjectPhase
from app.db.models.service import Service

Origen = Literal["linea", "manual", "repo"]


def linea(db: Session, p: Project) -> fases.Linea:
    # La misma prioridad que el listado de proyectos. Los proyectos heredados
    # sin familia reconocida conservan los rótulos de la categoría comercial.
    family = p.line_family if p.line_id is not None else (p.area.business_line if p.area else None)
    if family == "dev":
        return "dev"
    if family == "sec":
        return "infra"
    cat = db.scalar(select(Service.category).where(Service.id == p.service_id)) if p.service_id else None
    return fases.linea_de(cat)


def filas(db: Session, project_id: int) -> dict[str, ProjectPhase]:
    return {f.key: f for f in db.scalars(select(ProjectPhase).where(ProjectPhase.project_id == project_id)).all()}


def rotulo(db: Session, p: Project, clave: str) -> str:
    f = db.scalar(select(ProjectPhase).where(ProjectPhase.project_id == p.id, ProjectPhase.key == clave))
    return f.label if f is not None else fases.ROTULOS[linea(db, p)][clave][0]


def activa(db: Session, p: Project, clave: str) -> bool:
    f = db.scalar(select(ProjectPhase.enabled).where(ProjectPhase.project_id == p.id, ProjectPhase.key == clave))
    return f is None or bool(f)


def porcentaje(f: ProjectPhase | None, estado: str, hechas: int, total: int) -> tuple[int, Origen]:
    """Lo puesto a mano gana a lo leído del repositorio; sin ninguno, se calcula."""
    if f is not None and f.percent is not None:
        return f.percent, "manual"
    if f is not None and f.repo_percent is not None:
        return f.repo_percent, "repo"
    if estado == "done":
        return 100, "linea"
    if estado == "todo":
        return 0, "linea"
    return (round(100 * hechas / total) if total else 0), "linea"
