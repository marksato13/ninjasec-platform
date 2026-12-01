"""Repositorios de un proyecto. Los ve el equipo asignado; los cambian los admins.

    GET    /projects/{id}/repositories
    POST   /projects/{id}/repositories
    PUT    /projects/{id}/repositories/{repo_id}   nombre y estructura
    DELETE /projects/{id}/repositories/{repo_id}   quita el enlace; el repositorio no se toca
"""

from __future__ import annotations

import json
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.db.models.enums import RoleCode
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.project_repository import ProjectRepository
from app.modules.audit.services.audit_service import AuditService
from app.plantillas.catalogo import stack

router = APIRouter(prefix="/projects", tags=["projects"])

_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value)
_EQUIPO = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value, RoleCode.COLLABORATOR.value)


class RepositorioDatos(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
    template_code: str | None = None

    @field_validator("template_code")
    @classmethod
    def _estructura(cls, v: str | None) -> str | None:
        if v is not None and stack(v) is None:
            raise ValueError("Esa estructura no está en el catálogo")
        return v


class RepositorioIn(RepositorioDatos):
    url: str = Field(max_length=500)

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        v = v.strip().rstrip("/")
        try:
            partes = urlsplit(v)
        except ValueError:
            raise ValueError("La dirección no es válida") from None
        if partes.scheme != "https" or not partes.hostname:
            raise ValueError("La dirección debe empezar por https://")
        # Un enlace con `?token=` guardaría la clave en la base y en la auditoría.
        if partes.username or partes.password or partes.query or partes.fragment:
            raise ValueError("La dirección no puede llevar usuario, contraseña ni parámetros")
        return v.removesuffix(".git")


class RepositorioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    url: str
    template_code: str | None


def _repo(db: Session, p: Project, repo_id: int) -> ProjectRepository:
    repo = db.scalar(select(ProjectRepository).where(ProjectRepository.id == repo_id, ProjectRepository.project_id == p.id)
                     .with_for_update())
    if repo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repositorio no encontrado")
    return repo


def _proyecto(db: Session, user: CurrentUser, project_id: int) -> Project:
    q = select(Project).where(Project.id == project_id, Project.organization_id == user.organization_id)
    if user.role == RoleCode.COLLABORATOR.value:
        q = q.where(Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.user_id == user.id)))
    p = db.scalar(q)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    return p


@router.get("/{project_id}/repositories", response_model=list[RepositorioOut])
def listar(project_id: int, user: CurrentUser = Depends(_EQUIPO), db: Session = Depends(get_db)):
    p = _proyecto(db, user, project_id)
    return db.scalars(select(ProjectRepository).where(ProjectRepository.project_id == p.id).order_by(ProjectRepository.id)).all()


@router.post("/{project_id}/repositories", response_model=RepositorioOut, status_code=status.HTTP_201_CREATED)
def crear(project_id: int, payload: RepositorioIn, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    p = _proyecto(db, user, project_id)
    repo = ProjectRepository(organization_id=user.organization_id, project_id=p.id, **payload.model_dump())
    db.add(repo)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese repositorio ya está en el proyecto") from None
    AuditService(db).record(user.organization_id, "project_repository.created", "project_repositories", str(repo.id), user.id,
                            metadata_json=json.dumps({"project_id": p.id, "url": repo.url}))
    return repo


@router.put("/{project_id}/repositories/{repo_id}", response_model=RepositorioOut)
def editar(project_id: int, repo_id: int, payload: RepositorioDatos, user: CurrentUser = Depends(_ADMIN),
           db: Session = Depends(get_db)):
    p = _proyecto(db, user, project_id)
    repo = _repo(db, p, repo_id)
    repo.name, repo.template_code = payload.name, payload.template_code
    db.flush()
    salida = RepositorioOut.model_validate(repo)
    AuditService(db).record(user.organization_id, "project_repository.updated", "project_repositories", str(repo.id), user.id,
                            metadata_json=json.dumps({"project_id": p.id, "template_code": repo.template_code}))
    return salida


@router.delete("/{project_id}/repositories/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def quitar(project_id: int, repo_id: int, user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)) -> None:
    p = _proyecto(db, user, project_id)
    repo = _repo(db, p, repo_id)
    datos = {"project_id": p.id, "url": repo.url}
    db.delete(repo)
    db.flush()
    AuditService(db).record(user.organization_id, "project_repository.deleted", "project_repositories", str(repo_id), user.id,
                            metadata_json=json.dumps(datos))
