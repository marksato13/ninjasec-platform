"""Procedimientos versionados. Los leen los admins; los cambia el super_admin.

    GET    /workflow-templates                  versiones con sus pasos
    GET    /workflow-templates/stacks           estructuras de repositorio del catálogo (también colaboradores)
    POST   /workflow-templates/catalog          traer del catálogo lo que falte, en borrador
    POST   /workflow-templates                  crear la versión 1 de un procedimiento
    PUT    /workflow-templates/{id}             editar un borrador (se envía completo)
    POST   /workflow-templates/{id}/versions    abrir la versión siguiente, copiando esta
    POST   /workflow-templates/{id}/publish     publicar: retira la publicada anterior
    POST   /workflow-templates/{id}/retire      retirar una publicada
    DELETE /workflow-templates/{id}             quitar un borrador
"""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.core import fases
from app.db.models.enums import RoleCode
from app.db.models.service import Service
from app.db.models.workflow_template import WorkflowTemplateStep, WorkflowTemplateVersion
from app.modules.audit.services.audit_service import AuditService
from app.plantillas.catalogo import FLUJOS, STACKS

router = APIRouter(prefix="/workflow-templates", tags=["workflow-templates"])

_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value)
_EQUIPO = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value, RoleCode.COLLABORATOR.value)
_SUPER = require_roles(RoleCode.SUPER_ADMIN.value)

Codigo = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", min_length=2, max_length=40)]


def _texto(minimo: int, maximo: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)]


class PasoIn(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)

    code: Codigo
    title: _texto(3, 200)
    phase: str
    required: bool = True
    closure_rule: _texto(5, 300)
    evidence: _texto(0, 300) | None = None

    @field_validator("phase")
    @classmethod
    def _fase(cls, v: str) -> str:
        if not fases.es_valida(v):
            raise ValueError("Fase desconocida")
        return v


class PlantillaDatos(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: _texto(3, 160)
    summary: _texto(0, 300) | None = None
    formality: Literal["basica", "media", "alta"]
    service_id: int | None = None
    steps: list[PasoIn] = Field(max_length=60)

    @model_validator(mode="after")
    def _pasos(self):
        if len({p.code for p in self.steps}) != len(self.steps):
            raise ValueError("Hay dos pasos con el mismo código")
        orden = [fases.indice(p.phase) for p in self.steps]
        if orden != sorted(orden):
            raise ValueError("Los pasos deben seguir el orden de las fases")
        return self


class PlantillaIn(PlantillaDatos):
    code: Codigo


class PasoOut(PasoIn):
    model_config = ConfigDict(extra="ignore", from_attributes=True)

    id: int
    position: int


class PlantillaOut(BaseModel):
    id: int
    code: str
    version: int
    name: str
    summary: str | None
    formality: str
    status: str
    service_id: int | None
    updated_at: datetime
    steps: list[PasoOut]


class CarpetaOut(BaseModel):
    path: str
    purpose: str
    phase: str
    roles: list[str]
    required: bool
    example: str | None


class StackOut(BaseModel):
    code: str
    version: int
    name: str
    family: str
    summary: str
    stack: list[str]
    when_to_use: str
    folders: list[CarpetaOut]


def _salidas(db: Session, versiones) -> list[PlantillaOut]:
    pasos: dict[int, list[PasoOut]] = {v.id: [] for v in versiones}
    for p in db.scalars(select(WorkflowTemplateStep).where(WorkflowTemplateStep.template_version_id.in_(pasos))
                        .order_by(WorkflowTemplateStep.position, WorkflowTemplateStep.id)):
        pasos[p.template_version_id].append(PasoOut.model_validate(p))
    campos = [c for c in PlantillaOut.model_fields if c != "steps"]
    return [PlantillaOut(**{c: getattr(v, c) for c in campos}, steps=pasos[v.id]) for v in versiones]


def _version(db: Session, user: CurrentUser, version_id: int) -> WorkflowTemplateVersion:
    v = db.scalar(select(WorkflowTemplateVersion).where(
        WorkflowTemplateVersion.id == version_id, WorkflowTemplateVersion.organization_id == user.organization_id
    ).with_for_update().execution_options(populate_existing=True))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plantilla no encontrada")
    return v


def _borrador(v: WorkflowTemplateVersion) -> None:
    if v.status != "draft":
        raise HTTPException(status.HTTP_409_CONFLICT, "Solo se cambia un borrador. Abre la versión siguiente.")


def _servicio(db: Session, user: CurrentUser, service_id: int | None) -> None:
    if service_id is not None and db.scalar(select(Service.id).where(
            Service.id == service_id, Service.organization_id == user.organization_id
    ).with_for_update(read=True, key_share=True)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Servicio no encontrado")


def _poner_pasos(db: Session, v: WorkflowTemplateVersion, pasos: list[PasoIn]) -> None:
    db.add_all([WorkflowTemplateStep(organization_id=v.organization_id, template_version_id=v.id, position=n,
                                     **p.model_dump(include=set(PasoIn.model_fields)))
                for n, p in enumerate(pasos, 1)])
    db.flush()


def _auditar(db: Session, user: CurrentUser, v_id: int, accion: str, datos: dict) -> None:
    """record() hace el commit: el cambio y su auditoría se guardan juntos. La respuesta se arma antes."""
    AuditService(db).record(user.organization_id, f"workflow_template.{accion}", "workflow_template_versions", str(v_id),
                            user.id, metadata_json=json.dumps(datos))


def _ids(v: WorkflowTemplateVersion) -> dict:
    return {"code": v.code, "version": v.version}


def _guardar_nueva(db: Session, v: WorkflowTemplateVersion, pasos: list[PasoIn], repetida: str) -> None:
    db.add(v)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, repetida) from None
    _poner_pasos(db, v, pasos)


@router.get("", response_model=list[PlantillaOut])
def listar(user: CurrentUser = Depends(_ADMIN), db: Session = Depends(get_db)):
    return _salidas(db, db.scalars(select(WorkflowTemplateVersion).where(
        WorkflowTemplateVersion.organization_id == user.organization_id
    ).order_by(WorkflowTemplateVersion.code, WorkflowTemplateVersion.version.desc())).all())


@router.get("/stacks", response_model=list[StackOut])
def listar_stacks(_: CurrentUser = Depends(_EQUIPO)):
    return [StackOut(**asdict(s)) for s in STACKS]


@router.post("/catalog", response_model=list[PlantillaOut])
def traer_catalogo(user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    """Solo añade los códigos que no existen; nunca toca los que ya hay."""
    hay = set(db.scalars(select(WorkflowTemplateVersion.code).where(
        WorkflowTemplateVersion.organization_id == user.organization_id)))
    nuevos = [f for f in FLUJOS if f.code not in hay]
    for f in nuevos:
        v = WorkflowTemplateVersion(organization_id=user.organization_id, code=f.code, version=1, name=f.name,
                                    summary=f.summary, formality=f.formality, status="draft")
        _guardar_nueva(db, v, [PasoIn.model_validate(p) for p in f.steps], "Otra persona lo está trayendo ahora mismo")
    todas = listar(user, db)
    if nuevos:
        _auditar(db, user, 0, "catalog_imported", {"codes": [f.code for f in nuevos]})
    return todas


@router.post("", response_model=PlantillaOut, status_code=status.HTTP_201_CREATED)
def crear(payload: PlantillaIn, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    _servicio(db, user, payload.service_id)
    v = WorkflowTemplateVersion(organization_id=user.organization_id, version=1, status="draft",
                                **payload.model_dump(exclude={"steps"}))
    _guardar_nueva(db, v, payload.steps, "Ese código ya existe")
    salida = _salidas(db, [v])[0]
    _auditar(db, user, v.id, "created", _ids(v))
    return salida


@router.put("/{version_id}", response_model=PlantillaOut)
def editar(version_id: int, payload: PlantillaDatos, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    v = _version(db, user, version_id)
    _borrador(v)
    _servicio(db, user, payload.service_id)
    for campo, valor in payload.model_dump(exclude={"steps"}).items():
        setattr(v, campo, valor)
    db.execute(delete(WorkflowTemplateStep).where(WorkflowTemplateStep.template_version_id == v.id))
    _poner_pasos(db, v, payload.steps)
    salida = _salidas(db, [v])[0]
    _auditar(db, user, v.id, "updated", {**_ids(v), "steps": len(payload.steps)})
    return salida


@router.post("/{version_id}/versions", response_model=PlantillaOut, status_code=status.HTTP_201_CREATED)
def siguiente(version_id: int, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    v = _version(db, user, version_id)
    todas = db.scalars(select(WorkflowTemplateVersion).where(
        WorkflowTemplateVersion.organization_id == user.organization_id, WorkflowTemplateVersion.code == v.code)).all()
    if any(x.status == "draft" for x in todas):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya hay un borrador de este procedimiento")
    nueva = WorkflowTemplateVersion(
        organization_id=v.organization_id, service_id=v.service_id, code=v.code, version=max(x.version for x in todas) + 1,
        name=v.name, summary=v.summary, formality=v.formality, status="draft")
    pasos = [PasoIn(**p.model_dump(include=set(PasoIn.model_fields))) for p in _salidas(db, [v])[0].steps]
    _guardar_nueva(db, nueva, pasos, "Ya hay un borrador de este procedimiento")
    salida = _salidas(db, [nueva])[0]
    _auditar(db, user, nueva.id, "version_opened", _ids(nueva))
    return salida


@router.post("/{version_id}/publish", response_model=PlantillaOut)
def publicar(version_id: int, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    v = _version(db, user, version_id)
    _borrador(v)
    if db.scalar(select(WorkflowTemplateStep.id).where(
            WorkflowTemplateStep.template_version_id == v.id, WorkflowTemplateStep.required.is_(True)).limit(1)) is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Añade al menos un paso obligatorio antes de publicar")
    for otra in db.scalars(select(WorkflowTemplateVersion).where(
            WorkflowTemplateVersion.organization_id == v.organization_id, WorkflowTemplateVersion.code == v.code,
            WorkflowTemplateVersion.status == "published")).all():
        otra.status = "retired"
    v.status = "published"
    db.flush()
    salida = _salidas(db, [v])[0]
    _auditar(db, user, v.id, "published", _ids(v))
    return salida


@router.post("/{version_id}/retire", response_model=PlantillaOut)
def retirar(version_id: int, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)):
    v = _version(db, user, version_id)
    if v.status != "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "Solo se retira una versión publicada")
    v.status = "retired"
    db.flush()
    salida = _salidas(db, [v])[0]
    _auditar(db, user, v.id, "retired", _ids(v))
    return salida


@router.delete("/{version_id}", status_code=status.HTTP_204_NO_CONTENT)
def quitar(version_id: int, user: CurrentUser = Depends(_SUPER), db: Session = Depends(get_db)) -> None:
    v = _version(db, user, version_id)
    _borrador(v)
    datos = _ids(v)
    db.execute(delete(WorkflowTemplateStep).where(WorkflowTemplateStep.template_version_id == v.id))
    db.delete(v)
    db.flush()
    _auditar(db, user, version_id, "deleted", datos)
