"""Evidencia de vínculos del portal para un cliente, sin datos personales."""

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import limite
from app.db.models.audit_log import AuditLog
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.user import User
from app.modules.auth.schemas import CurrentUser


class PortalAccessEvents(BaseModel):
    granted: int
    revoked: int


class PortalAccessEvidence(BaseModel):
    client_id: int
    linked_profiles: int
    enabled_accounts: int
    disabled_accounts: int
    events: PortalAccessEvents | None


def _access_events(db: Session, organization_id: int, client_id: int) -> PortalAccessEvents:
    grant = "client.access_granted"
    revoke = "client.access_revoked"
    granted, revoked = db.execute(
        select(
            func.count(case((AuditLog.action == grant, 1))),
            func.count(case((AuditLog.action == revoke, 1))),
        ).where(
            AuditLog.organization_id == organization_id,
            AuditLog.entity_type == "clients",
            AuditLog.entity_id == str(client_id),
            AuditLog.action.in_((grant, revoke)),
        )
    ).one()
    return PortalAccessEvents(granted=granted, revoked=revoked)


def get_portal_access_evidence(db: Session, user: CurrentUser, client_id: int) -> PortalAccessEvidence:
    if user.role != RoleCode.SUPER_ADMIN.value:
        modules = de_persona(db, user).modulos
        required = (modules[code] for code in ("sgsi", "clients", "users"))
        if any(module.level not in {"read", "write"} or module.linea == "none" for module in required):
            raise HTTPException(403, "La evidencia requiere lectura de Gestión SGSI, Clientes y Usuarios.")
    if not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente no encontrado.")

    scope = limite(db)
    enabled = and_(
        User.role_code == RoleCode.CLIENT,
        User.is_active.is_(True),
        User.status == UserStatus.ACTIVE,
        User.archived_at.is_(None),
    )
    query = (
        select(func.count(ClientProfile.id), func.count(case((enabled, 1))))
        .join(User, User.id == ClientProfile.user_id)
        .where(ClientProfile.client_id == client_id, User.organization_id == user.organization_id)
    )
    if scope is not None:
        query = query.where(User.id.in_(scope.personas()))
    linked, active = db.execute(query).one()

    # El historial de un administrador limitado solo incluye sus propios eventos.
    events = None if scope is not None else _access_events(db, user.organization_id, client_id)
    return PortalAccessEvidence(
        client_id=client_id,
        linked_profiles=linked,
        enabled_accounts=active,
        disabled_accounts=linked - active,
        events=events,
    )
