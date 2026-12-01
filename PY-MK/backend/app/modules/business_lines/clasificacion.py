"""A qué línea pertenece cada cosa. Solo el super_admin.

Decide qué ve cada admin (`app/common/filtro_lineas.py`).
Un cliente puede tener varias líneas; lo demás, una o ninguna. Cotizaciones y órdenes
no se clasifican: son de la línea de su solicitud.
"""

from __future__ import annotations

import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.db.models.business_line import BusinessLine, ClientLine
from app.db.models.client import Client
from app.db.models.enums import RoleCode
from app.db.models.job_application import JobApplication
from app.db.models.lead import Lead
from app.db.models.project import Project
from app.db.models.service import Service
from app.db.models.support_ticket import SupportTicket
from app.db.models.work_order import WorkRequest
from app.modules.audit.services.audit_service import AuditService

router = APIRouter(prefix="/business-lines/classification", tags=["business-lines"])

_SUPER_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value)

Entidad = Literal["client", "project", "service", "lead", "request", "ticket"]

_MODELOS = {
    "client": (Client, Client.company_name),
    "project": (Project, Project.name),
    "service": (Service, Service.title),
    "lead": (Lead, Lead.contact_name),
    "request": (WorkRequest, WorkRequest.title),
    "ticket": (SupportTicket, SupportTicket.title),
}


class ClasificadoOut(BaseModel):
    entity: Entidad
    id: int
    name: str
    line_ids: list[int]


class PostulacionClasificadaOut(BaseModel):
    id: int
    name: str
    line_ids: list[int]


class LineasIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    line_ids: list[int] = Field(max_length=100)


def _de_la_organizacion(modelo, org: int):
    if modelo is JobApplication:
        # No lleva organización: es de la de su línea. Sin línea, de quien la clasifique.
        return or_(modelo.line_id.is_(None), modelo.line_id.in_(
            select(BusinessLine.id).where(BusinessLine.organization_id == org)))
    return modelo.organization_id == org


def _lineas_actuales(db: Session, entity: str, fila) -> list[int]:
    if entity == "client":
        return sorted(db.scalars(select(ClientLine.line_id).where(ClientLine.client_id == fila.id)))
    return [fila.line_id] if fila.line_id else []


@router.get("", response_model=list[ClasificadoOut])
def listar(user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)):
    """Todo lo clasificable de la organización; lo que no tiene línea va primero."""
    de_cliente: dict[int, list[int]] = {}
    for cid, lid in db.execute(select(ClientLine.client_id, ClientLine.line_id).order_by(ClientLine.line_id)):
        de_cliente.setdefault(cid, []).append(lid)
    salida = []
    for entity, (modelo, nombre) in _MODELOS.items():
        columna = modelo.id if entity == "client" else modelo.line_id
        for id_, texto, linea in db.execute(select(modelo.id, nombre, columna).where(
                _de_la_organizacion(modelo, user.organization_id)).order_by(nombre, modelo.id)):
            ids = de_cliente.get(id_, []) if entity == "client" else [linea] if linea else []
            salida.append(ClasificadoOut(entity=entity, id=id_, name=texto, line_ids=ids))
    return sorted(salida, key=lambda x: bool(x.line_ids))


@router.get("/applications", response_model=list[PostulacionClasificadaOut])
def listar_postulaciones(user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)):
    """Las postulaciones van aparte: su tabla no lleva organización."""
    filas = db.execute(select(JobApplication.id, JobApplication.full_name, JobApplication.line_id).where(
        _de_la_organizacion(JobApplication, user.organization_id)).order_by(JobApplication.full_name, JobApplication.id))
    salida = [PostulacionClasificadaOut(id=i, name=n, line_ids=[x] if x else []) for i, n, x in filas]
    return sorted(salida, key=lambda x: bool(x.line_ids))


# Antes que `/{entity}/{entity_id}`, que también casaría.
@router.put("/applications/{application_id}", response_model=PostulacionClasificadaOut)
def clasificar_postulacion(
    application_id: int, payload: LineasIn,
    user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db),
):
    fila = _guardar(db, user, "application", JobApplication, application_id, payload)
    return PostulacionClasificadaOut(id=application_id, name=fila.full_name, line_ids=sorted(set(payload.line_ids)))


@router.put("/{entity}/{entity_id}", response_model=ClasificadoOut)
def clasificar(
    entity: Entidad, entity_id: int, payload: LineasIn,
    user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db),
):
    modelo, nombre = _MODELOS[entity]
    fila = _guardar(db, user, entity, modelo, entity_id, payload)
    return ClasificadoOut(entity=entity, id=entity_id, name=getattr(fila, nombre.key), line_ids=sorted(set(payload.line_ids)))


def _guardar(db: Session, user: CurrentUser, entity: str, modelo, entity_id: int, payload: LineasIn):
    fila = db.scalar(select(modelo).where(
        modelo.id == entity_id, _de_la_organizacion(modelo, user.organization_id)).with_for_update())
    if fila is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontrado")
    ids = set(payload.line_ids)
    if entity != "client" and len(ids) > 1:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Solo un cliente puede tener varias líneas")
    propias = set(db.scalars(select(BusinessLine.id).where(
        BusinessLine.id.in_(ids), BusinessLine.organization_id == user.organization_id)))
    if propias != ids:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Línea no encontrada")
    antes = set(_lineas_actuales(db, entity, fila))
    if antes != ids:
        if entity == "client":
            db.execute(delete(ClientLine).where(
                ClientLine.client_id == entity_id, ClientLine.line_id.in_(antes - ids)))
            db.add_all([ClientLine(client_id=entity_id, line_id=x) for x in sorted(ids - antes)])
        else:
            fila.line_id = next(iter(ids), None)
        db.flush()
        AuditService(db).record(
            user.organization_id, f"{entity}.line_updated", modelo.__tablename__, str(entity_id), user.id,
            metadata_json=json.dumps({"before": sorted(antes), "after": sorted(ids)}))
    return fila
