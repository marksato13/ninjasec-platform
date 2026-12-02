from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base

TIPOS = ("levantamiento", "requisitos", "prototipo", "diseno", "codigo", "pruebas", "despliegue", "entrega")


class ProjectEvidence(Base):
    """Un enlace que demuestra un paso del proyecto y la herramienta con que se hizo.

    El cliente solo recibe las que un admin le muestra (`client_visible`).
    """

    __tablename__ = "project_evidence"
    __table_args__ = (
        CheckConstraint("kind IN (" + ", ".join(f"'{t}'" for t in TIPOS) + ")", name="kind"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(14), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False)
    tool: Mapped[str | None] = mapped_column(String(40), nullable=True)
    requirement_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    """Por código, que se conserva de una versión de requisitos a otra."""
    client_visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
