"""Alianzas de proyecto, con liquidaciones registradas en moneda menor."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, get_current_user
from app.common.deps.database import get_db
from app.common.filtro_lineas import gestiona, solo_personas
from app.db.models.alliance import AllianceAssignment, AllianceDelivery, AlliancePartner, AllianceSettlement
from app.db.models.enums import RoleCode
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from app.modules.audit.services.audit_service import AuditService
from app.modules.projects.services.members import lock_project
from app.modules.tracking.router import _cargar

router = APIRouter(prefix="/alliances", tags=["alliances"])
ADMINS = {RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value}
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]


class PartnerInput(BaseModel):
    name: Name


class AssignmentInput(BaseModel):
    partner_id: int
    user_id: int


class DeliveryInput(BaseModel):
    assignment_id: int
    title: Label
    shared: bool = False


class SettlementInput(BaseModel):
    assignment_id: int
    concept: Label
    amount_minor: int = Field(gt=0, le=1_000_000_000)
    currency: Literal["PEN", "USD"]


def _missing():
    return HTTPException(404, "Alianza o proyecto fuera de alcance")


def _assignments(project):
    return select(AllianceAssignment).where(
        AllianceAssignment.organization_id == project.organization_id,
        AllianceAssignment.project_id == project.id,
    )


def _record(db, actor, entity, row):
    db.add(row)
    db.flush()
    AuditService(db).record(actor.organization_id, f"{entity}.created", entity, str(row.id), actor.id)
    return row.id


def _managed(db, actor, project_id):
    project, _ = _cargar(db, actor, project_id)
    if actor.role not in ADMINS or not gestiona(db, project):
        raise HTTPException(403, "Permiso de gestión requerido")
    locked = lock_project(db, project_id, actor.organization_id)
    if locked is None:
        raise _missing()
    return locked


def _assignment(db, project, assignment_id):
    row = db.scalar(_assignments(project).where(AllianceAssignment.id == assignment_id))
    if row is None:
        raise _missing()
    return row


@router.get("/projects")
def my_projects(actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if actor.role != RoleCode.PARTNER:
        raise HTTPException(403, "Ruta de aliados externos")
    items = db.execute(
        select(Project.id, Project.name).join(AllianceAssignment, AllianceAssignment.project_id == Project.id)
        .where(Project.organization_id == actor.organization_id,
               AllianceAssignment.organization_id == actor.organization_id, AllianceAssignment.user_id == actor.id)
        .distinct().order_by(Project.id)
    )
    return [{"id": pid, "name": name} for pid, name in items]


@router.get("/projects/{project_id}")
def project_view(project_id: int, actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if actor.role == RoleCode.PARTNER:
        project = db.scalar(select(Project).where(Project.id == project_id,
                                                   Project.organization_id == actor.organization_id))
        if project is None:
            raise _missing()
    else:
        project, _ = _cargar(db, actor, project_id)
    manage = actor.role in ADMINS and gestiona(db, project)
    is_client = actor.role == RoleCode.CLIENT.value
    org = project.organization_id
    assignments = db.execute(
        _assignments(project).add_columns(AlliancePartner.name)
        .join(AlliancePartner, AlliancePartner.id == AllianceAssignment.partner_id)
        .where(AlliancePartner.organization_id == org)
        .order_by(AllianceAssignment.id)
    ).all()
    visible = [row for row, _ in assignments if manage or (not is_client and row.user_id == actor.id)]
    if not manage and not is_client and not visible:
        raise _missing()
    assigned_ids = [row.id for row, _ in assignments]
    own_ids = [row.id for row in visible]
    deliveries = db.scalars(select(AllianceDelivery).where(
        AllianceDelivery.organization_id == org, AllianceDelivery.assignment_id.in_(assigned_ids),
        AllianceDelivery.shared.is_(True) | AllianceDelivery.assignment_id.in_(own_ids),
    ).order_by(AllianceDelivery.id))
    settlements = [] if is_client else db.scalars(select(AllianceSettlement).where(
        AllianceSettlement.organization_id == org, AllianceSettlement.assignment_id.in_(own_ids),
    ).order_by(AllianceSettlement.id)).all()
    partners = db.scalars(select(AlliancePartner).where(
        AlliancePartner.organization_id == org).order_by(AlliancePartner.name)) if manage else []
    return {
        "can_manage": manage,
        "partners": [{"id": p.id, "name": p.name} for p in partners],
        "assignments": [{"id": a.id, "partner_id": a.partner_id, "partner_name": name}
                        for a, name in assignments if not is_client and a.id in own_ids],
        "deliveries": [{"id": d.id, "title": d.title, "assignment_id": d.assignment_id, "shared": d.shared}
                       for d in deliveries],
        "settlements": [{"id": s.id, "concept": s.concept, "amount_minor": s.amount_minor,
                         "currency": s.currency, "assignment_id": s.assignment_id} for s in settlements],
    }


@router.post("/partners")
def create_partner(payload: PartnerInput, actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if actor.role not in ADMINS:
        raise HTTPException(403, "Permiso de gestión requerido")
    db.scalar(select(Organization.id).where(Organization.id == actor.organization_id).with_for_update())
    existing = db.scalar(select(AlliancePartner.id).where(
        AlliancePartner.organization_id == actor.organization_id, AlliancePartner.name == payload.name))
    return {"id": existing if existing is not None else _record(db, actor, "alliance_partners",
            AlliancePartner(organization_id=actor.organization_id, name=payload.name))}


@router.post("/projects/{project_id}/assignments")
def create_assignment(project_id: int, payload: AssignmentInput,
                      actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _managed(db, actor, project_id)
    partner = db.scalar(select(AlliancePartner.id).where(
        AlliancePartner.id == payload.partner_id, AlliancePartner.organization_id == project.organization_id))
    member = db.scalar(solo_personas(db, select(User.id).where(
        User.id == payload.user_id, User.organization_id == project.organization_id,
        User.is_active.is_(True),
        or_(User.role_code == RoleCode.PARTNER,
            (User.role_code == RoleCode.COLLABORATOR) & select(ProjectMember.id).where(
                ProjectMember.user_id == User.id, ProjectMember.project_id == project.id).exists()),
    ), User.id).limit(1))
    if partner is None or member is None:
        raise _missing()
    existing = db.scalar(_assignments(project).where(
        AllianceAssignment.partner_id == partner, AllianceAssignment.user_id == member))
    if existing is not None:
        return {"id": existing.id}
    return {"id": _record(db, actor, "alliance_assignments", AllianceAssignment(
        organization_id=project.organization_id, project_id=project.id, partner_id=partner, user_id=member))}


@router.post("/projects/{project_id}/deliveries")
def create_delivery(project_id: int, payload: DeliveryInput,
                    actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _managed(db, actor, project_id)
    _assignment(db, project, payload.assignment_id)
    return {"id": _record(db, actor, "alliance_deliveries", AllianceDelivery(
        organization_id=project.organization_id, **payload.model_dump()))}


@router.post("/projects/{project_id}/settlements")
def create_settlement(project_id: int, payload: SettlementInput,
                      actor: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    project = _managed(db, actor, project_id)
    _assignment(db, project, payload.assignment_id)
    existing = db.scalar(select(AllianceSettlement).where(
        AllianceSettlement.organization_id == project.organization_id,
        AllianceSettlement.assignment_id.in_(_assignments(project).with_only_columns(AllianceAssignment.id)),
        AllianceSettlement.concept == payload.concept))
    if existing is not None:
        if (existing.assignment_id, existing.amount_minor, existing.currency) != (
            payload.assignment_id, payload.amount_minor, payload.currency
        ):
            raise HTTPException(409, "Ya hay una liquidación distinta para este concepto")
        return {"id": existing.id}
    return {"id": _record(db, actor, "alliance_settlements", AllianceSettlement(
        organization_id=project.organization_id, **payload.model_dump()))}
