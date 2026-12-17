"""Evidencia de la primera atención interna registrada en Tickets."""

from datetime import UTC, datetime

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import limite
from app.db.models.enums import RoleCode, TicketStatus
from app.db.models.support_ticket import SupportTicket, SupportTicketEvent
from app.db.models.user import User

DETAIL_LIMIT = 100
STAFF = (RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.COLLABORATOR)


class IncidentEvidenceItem(BaseModel):
    ticket_id: int
    status: TicketStatus
    opened_at: datetime
    first_attention_at: datetime | None
    attention_minutes: int | None


class IncidentEvidence(BaseModel):
    client_id: int
    total: int
    with_attention: int
    items: list[IncidentEvidenceItem]


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def get_incident_evidence(db: Session, user, client_id: int) -> IncidentEvidence:
    if user.role != RoleCode.SUPER_ADMIN.value:
        access = de_persona(db, user).modulos
        if any(access[code].level not in {"read", "write"} for code in ("sgsi", "tickets")):
            raise HTTPException(403, "La evidencia requiere acceso de lectura a Gestión SGSI y Tickets.")
    if not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente no encontrado.")

    # El autor solo permite validar el evento histórico. No se devuelve su identidad.
    author = User.__table__.alias("attention_author")
    event = SupportTicketEvent.__table__
    attention = (
        select(func.min(event.c.created_at))
        .select_from(event.join(author, author.c.id == event.c.user_id))
        .where(
            event.c.ticket_id == SupportTicket.id,
            event.c.event_type == "status_change",
            event.c.from_status.in_(("open", "pending")),
            event.c.to_status == "in_progress",
            event.c.created_at >= SupportTicket.opened_at,
            author.c.organization_id == user.organization_id,
            author.c.role_code.in_(STAFF),
        )
        .correlate(SupportTicket)
        .scalar_subquery()
    )
    incidents = select(
        SupportTicket.id.label("ticket_id"), SupportTicket.status, SupportTicket.opened_at,
        attention.label("first_attention_at"),
    ).where(
        SupportTicket.organization_id == user.organization_id,
        SupportTicket.client_id == client_id,
        SupportTicket.kind == "incidencia",
        func.lower(func.trim(SupportTicket.category)) == "incident",
    )
    if (scope := limite(db)) is not None:
        incidents = incidents.where(scope.condicion("support_tickets", SupportTicket))

    scope_rows = incidents.subquery()
    query = select(
        scope_rows, func.count().over().label("total"),
        func.count(scope_rows.c.first_attention_at).over().label("with_attention"),
    ).order_by(scope_rows.c.opened_at.desc(), scope_rows.c.ticket_id.desc()).limit(DETAIL_LIMIT)
    rows = db.execute(query).mappings().all()
    items = []
    for row in rows:
        opened = _utc(row["opened_at"])
        first = row["first_attention_at"]
        attended = _utc(first) if first is not None else None
        items.append(IncidentEvidenceItem(
            ticket_id=row["ticket_id"], status=row["status"], opened_at=opened,
            first_attention_at=attended,
            attention_minutes=int((attended - opened).total_seconds() // 60) if attended is not None else None,
        ))
    return IncidentEvidence(
        client_id=client_id, total=rows[0]["total"] if rows else 0,
        with_attention=rows[0]["with_attention"] if rows else 0, items=items,
    )
