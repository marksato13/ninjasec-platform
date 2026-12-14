"""Evidencia operativa. Una coincidencia de cliente por sí sola nunca da acceso."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.common import accesos
from app.common.alcance import clientes_visibles
from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.common.filtro_lineas import gestiona
from app.db.models.enums import RoleCode
from app.db.models.project import Project
from app.db.models.security_review import ReviewFinding, SecurityReview
from app.db.models.support_ticket import SupportTicket
from app.modules.audit.services.audit_service import AuditService
from app.modules.projects.schemas.task import TaskEvidence

router = APIRouter(prefix="/evidence")
_managers = require_roles("super_admin", "admin")


class LinkedProject(BaseModel):
    project_id: int | None
    project_name: str | None


class LinkProject(BaseModel):
    project_id: int


def allowed(db, user, module, *, write=False):
    if user.role == RoleCode.SUPER_ADMIN:
        return True
    if user.role not in (RoleCode.ADMIN, RoleCode.COLLABORATOR):
        return False
    access = accesos.de_persona(db, user).modulos[module].level
    return access == "write" or (not write and access == "read")


def missing():
    return HTTPException(404, "Referencia no disponible para este proyecto.")


def project_for(db, user, project_id):
    project = db.scalar(select(Project).where(
        Project.id == project_id, Project.organization_id == user.organization_id,
    ))
    if project is None or not gestiona(db, project):
        raise missing()
    return project


def ticket_for(db, user, ticket_id, *, write=False):
    if not allowed(db, user, "tickets", write=write):
        raise missing()
    stmt = select(SupportTicket).where(
        SupportTicket.id == ticket_id, SupportTicket.organization_id == user.organization_id,
    )
    ticket = db.scalar(stmt.with_for_update() if write else stmt)
    if ticket is None:
        raise missing()
    return ticket


@router.get("/tickets/{ticket_id}", response_model=LinkedProject)
def linked_project(ticket_id: int, user: CurrentUser = Depends(_managers), db: Session = Depends(get_db)):
    ticket = ticket_for(db, user, ticket_id)
    pid = ticket.converted_project_id or ticket.evidence_project_id
    if pid is None:
        return LinkedProject(project_id=None, project_name=None)
    project = project_for(db, user, pid)
    if project.client_id != ticket.client_id:
        raise missing()
    return LinkedProject(project_id=project.id, project_name=project.name)


@router.put("/tickets/{ticket_id}", response_model=LinkedProject)
def link_incident(ticket_id: int, payload: LinkProject,
                  user: CurrentUser = Depends(_managers), db: Session = Depends(get_db)):
    ticket = ticket_for(db, user, ticket_id, write=True)
    project = project_for(db, user, payload.project_id)
    if not project.client_id or project.client_id != ticket.client_id:
        raise missing()
    if ticket.kind != "incidencia" or ticket.converted_project_id or ticket.evidence_project_id:
        raise HTTPException(409, "Solo se puede vincular una incidencia sin proyecto.")
    ticket.evidence_project_id = project.id
    result = LinkedProject(project_id=project.id, project_name=project.name)
    AuditService(db).record(user.organization_id, "support_ticket.project_linked", "support_ticket",
                            str(ticket.id), user.id, metadata_json=json.dumps({"project_id": project.id}))
    return result


def catalog(db, user, projects):
    """Una consulta para todos los proyectos visibles. No incluir claves internas en la respuesta."""
    if not projects or not allowed(db, user, "tickets"):
        return {}
    can_review = allowed(db, user, "reviews")
    ticket, finding, review = SupportTicket, ReviewFinding, SecurityReview
    stmt = (select(Project.id, ticket.id, ticket.title, finding.id, finding.title, review.id)
        .select_from(Project)
        .join(ticket, and_(
            ticket.organization_id == Project.organization_id, ticket.client_id == Project.client_id,
            or_(ticket.converted_project_id == Project.id, ticket.evidence_project_id == Project.id)))
        .outerjoin(finding, ticket.finding_id == finding.id)
        .outerjoin(review, and_(review.id == finding.review_id,
            review.organization_id == Project.organization_id, review.client_id == Project.client_id,
            or_(ticket.review_id.is_(None), ticket.review_id == review.id),
            review.reviewer_user_id == user.id if user.role == RoleCode.COLLABORATOR else True))
        .where(Project.id.in_(projects), Project.organization_id == user.organization_id)
        .order_by(ticket.id.desc()))
    if user.role == RoleCode.COLLABORATOR:
        stmt = stmt.where(ticket.client_id.in_(clientes_visibles(user)))
    result = {}
    for pid, tid, title, fid, finding_title, rid in db.execute(stmt):
        result[pid, tid, None] = TaskEvidence(kind="ticket", id=tid, title=title)
        if can_review and rid is not None:
            result[pid, None, fid] = TaskEvidence(kind="finding", id=fid, title=finding_title, review_id=rid)
    return result


@router.get("", response_model=list[TaskEvidence])
def project_evidence(project_id: int, user: CurrentUser = Depends(_managers), db: Session = Depends(get_db)):
    project_for(db, user, project_id)
    return list(catalog(db, user, {project_id}).values())


def evidence_for(db, user, task):
    if task.ticket_id is None and task.finding_id is None:
        return None
    return catalog(db, user, {task.project_id}).get((task.project_id, task.ticket_id, task.finding_id))


def bind(db, user, task, payload, project):
    if not {"ticket_id", "finding_id"}.intersection(payload.model_fields_set):
        return
    if not gestiona(db, project):
        raise missing()
    options = catalog(db, user, {project.id})
    for tid, fid in [(task.ticket_id, task.finding_id), (payload.ticket_id, payload.finding_id)]:
        if (tid or fid) and (project.id, tid, fid) not in options:
            raise missing()
    task.ticket_id, task.finding_id = payload.ticket_id, payload.finding_id
