"""Aprobación de la versión vigente por el representante designado."""

from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import fases
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.project import Project
from app.db.models.requirement_version import RequirementVersion
from app.db.models.user import User

ApprovalStatus = Literal["unassigned", "pending", "approved"]
BLOQUEO = "Falta la aprobación de los requisitos en el portal del cliente."
SIN_REPRESENTANTE = "Pendiente de designar al representante del cliente."


def lock_project(db: Session, project: Project) -> None:
    db.execute(select(Project.id).where(Project.id == project.id).with_for_update())
    db.refresh(project)


def eligible_representatives(project: Project):
    return (
        select(User.id, User.full_name)
        .join(ClientProfile, ClientProfile.user_id == User.id)
        .where(
            User.organization_id == project.organization_id,
            User.role_code == RoleCode.CLIENT,
            User.is_active.is_(True),
            User.status == UserStatus.ACTIVE,
            ClientProfile.client_id == project.client_id,
        )
    )


def representative_assigned(db: Session, project: Project) -> bool:
    if project.requirement_approver_id is None or project.client_id is None:
        return False
    return db.execute(
        eligible_representatives(project).where(User.id == project.requirement_approver_id)
    ).first() is not None


def approval_status(db: Session, project: Project, *, visible_only: bool = False) -> ApprovalStatus | None:
    if project.requirement_approval_phase is None:
        return None
    if not representative_assigned(db, project):
        return "unassigned"
    versions = select(RequirementVersion).where(
        RequirementVersion.project_id == project.id,
        RequirementVersion.organization_id == project.organization_id,
    )
    if visible_only:
        versions = versions.where(RequirementVersion.status != "borrador")
    latest = db.scalar(versions.order_by(RequirementVersion.number.desc()).limit(1))
    if (
        latest is not None
        and latest.status == "aprobado"
        and latest.decided_by == project.requirement_approver_id
        and latest.decided_at is not None
        and project.requirement_approver_since is not None
        and latest.decided_at >= project.requirement_approver_since
    ):
        return "approved"
    return "pending"


def beyond_gate(project: Project, phase: str) -> bool:
    gate = project.requirement_approval_phase
    return gate is not None and fases.indice(phase) > fases.indice(gate)


def ensure_approved(db: Session, project: Project) -> None:
    approval = approval_status(db, project)
    if approval in ("unassigned", "pending"):
        message = SIN_REPRESENTANTE if approval == "unassigned" else BLOQUEO
        raise HTTPException(status.HTTP_409_CONFLICT, message)


def ensure_phase_advance(db: Session, project: Project, phase: str) -> None:
    if beyond_gate(project, phase) and fases.indice(phase) > fases.indice(project.phase):
        ensure_approved(db, project)
