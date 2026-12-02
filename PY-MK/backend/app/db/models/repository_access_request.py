from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base

ESTADOS = ("pendiente", "concedido", "rechazado")


class RepositoryAccessRequest(Base):
    """Alguien del proyecto pide entrar a un repositorio que no puede abrir.

    La invitación en GitHub la hace un admin a mano: aquí solo queda el pedido y su respuesta.
    """

    __tablename__ = "repository_access_requests"
    __table_args__ = (
        CheckConstraint("status IN (" + ", ".join(f"'{e}'" for e in ESTADOS) + ")", name="status"),
        # Un solo pedido abierto por persona y repositorio.
        Index("uq_repository_access_pending", "repository_id", "requested_by", unique=True,
              postgresql_where=text("status = 'pendiente'"), sqlite_where=text("status = 'pendiente'")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    repository_id: Mapped[int] = mapped_column(ForeignKey("project_repositories.id", ondelete="CASCADE"), nullable=False)
    requested_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    github_user: Mapped[str] = mapped_column(String(39), nullable=False)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="pendiente")
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
