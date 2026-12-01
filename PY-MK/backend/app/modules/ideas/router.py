"""Ideas de proyecto. Solo admins; cada uno ve las de sus líneas.

    GET    /project-ideas               lista
    POST   /project-ideas               crear
    PUT    /project-ideas/{id}          editar
    DELETE /project-ideas/{id}          borrar, si no se convirtió
    POST   /project-ideas/{id}/convert  crear el proyecto
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.common.filtro_lineas import limite
from app.db.models.client import Client
from app.db.models.enums import ProjectStatus, RoleCode
from app.db.models.project import Project
from app.db.models.project_idea import ProjectIdea
from app.db.models.project_type import ProjectType
from app.db.models.service import Service
from app.modules.audit.services.audit_service import AuditService
from app.modules.business_lines.router import lineas_de

router = APIRouter(prefix="/project-ideas", tags=["project-ideas"])

_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value)

Titulo = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=160)]


def _texto(maximo: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=maximo)]


class IdeaIn(BaseModel):
    """Al editar se envía completa."""

    model_config = ConfigDict(extra="forbid")

    title: Titulo
    problem: _texto(1000) | None = None
    stack: _texto(500) | None = None
    prompt: _texto(4000) | None = None
    status: Literal["new", "evaluating", "ready", "discarded"] = "new"
    line_id: int | None = None
    service_id: int | None = None


class ConvertirIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_type_id: int
    # Hace falta si la idea no tiene servicio: de él sale el área.
    service_id: int | None = None
    client_id: int | None = None
    name: Titulo | None = None


class IdeaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    problem: str | None
    stack: str | None
    prompt: str | None
    status: str
    line_id: int | None
    service_id: int | None
    project_id: int | None
    created_at: datetime
    updated_at: datetime


def _idea(db: Session, user: CurrentUser, idea_id: int) -> ProjectIdea:
    """Bloqueada: dos conversiones a la vez no crean dos proyectos."""
    idea = db.scalar(select(ProjectIdea).where(
        ProjectIdea.id == idea_id, ProjectIdea.organization_id == user.organization_id
    ).with_for_update().execution_options(populate_existing=True))
    if idea is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Idea no encontrada")
    return idea


def _servicio(db: Session, user: CurrentUser, service_id: int) -> Service:
    s = db.scalar(select(Service).where(Service.id == service_id, Service.organization_id == user.organization_id))
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Servicio no encontrado")
    return s


def _comprobar(db: Session, user: CurrentUser, p: IdeaIn, actual: int | None = None) -> None:
    """La línea que ya tiene se conserva aunque después se apague."""
    if p.line_id is not None and p.line_id != actual and p.line_id not in {x.id for x in lineas_de(db, user)}:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Línea no encontrada")
    if p.service_id is not None:
        _servicio(db, user, p.service_id)


def _valores(p: IdeaIn) -> dict:
    datos = p.model_dump()
    return {**datos, **{k: datos[k] or None for k in ("problem", "stack", "prompt")}}


@router.get("", response_model=list[IdeaOut])
def listar(user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    return db.scalars(select(ProjectIdea).where(ProjectIdea.organization_id == user.organization_id)
                      .order_by(ProjectIdea.id.desc()).limit(500)).all()


@router.post("", response_model=IdeaOut, status_code=status.HTTP_201_CREATED)
def crear(payload: IdeaIn, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    _comprobar(db, user, payload)
    # Sin línea, la pone `filtro_lineas`.
    idea = ProjectIdea(organization_id=user.organization_id, **_valores(payload))
    db.add(idea)
    db.flush()
    AuditService(db).record(user.organization_id, "project_idea.created", "project_ideas", str(idea.id), user.id)
    return idea


@router.put("/{idea_id}", response_model=IdeaOut)
def editar(idea_id: int, payload: IdeaIn, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    idea = _idea(db, user, idea_id)
    if idea.project_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya es un proyecto: edítalo allí")
    _comprobar(db, user, payload, idea.line_id)
    if payload.line_id is None and limite(db) is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Elige una línea: sin ella dejarías de verla")
    for campo, valor in _valores(payload).items():
        setattr(idea, campo, valor)
    db.flush()
    AuditService(db).record(user.organization_id, "project_idea.updated", "project_ideas", str(idea.id), user.id)
    return idea


@router.delete("/{idea_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar(idea_id: int, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)) -> None:
    idea = _idea(db, user, idea_id)
    if idea.project_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya es un proyecto: no se borra")
    titulo = idea.title
    db.delete(idea)
    db.flush()
    AuditService(db).record(user.organization_id, "project_idea.deleted", "project_ideas", str(idea_id), user.id,
                            metadata_json=json.dumps({"title": titulo}))


@router.post("/{idea_id}/convert", response_model=IdeaOut, status_code=status.HTTP_201_CREATED)
def convertir(idea_id: int, payload: ConvertirIn, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    """El proyecto nace en planificación, sin equipo y, si no se elige cliente, interno."""
    idea = _idea(db, user, idea_id)
    if idea.project_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta idea ya es un proyecto")
    service_id = payload.service_id or idea.service_id
    if service_id is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Elige el servicio")
    servicio = _servicio(db, user, service_id)
    if not servicio.area_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese servicio no tiene área")
    tipo = db.get(ProjectType, payload.project_type_id)
    if tipo is None or tipo.organization_id not in (None, user.organization_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de proyecto no encontrado")
    if payload.client_id is not None and db.scalar(select(Client.id).where(
            Client.id == payload.client_id, Client.organization_id == user.organization_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cliente no encontrado")
    proyecto = Project(
        organization_id=user.organization_id, client_id=payload.client_id, project_type_id=tipo.id,
        area_id=servicio.area_id, service_id=servicio.id, line_id=idea.line_id, name=payload.name or idea.title,
        description=idea.problem[:255] if idea.problem else None, status=ProjectStatus.PLANNING,
    )
    db.add(proyecto)
    db.flush()
    idea.project_id = proyecto.id
    idea.service_id = servicio.id
    db.flush()
    AuditService(db).record(user.organization_id, "project_idea.converted", "project_ideas", str(idea.id), user.id,
                            metadata_json=json.dumps({"project_id": proyecto.id}))
    return idea
