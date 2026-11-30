from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base

_ABIERTA = text("status IN ('borrador', 'enviado')")


class RequirementVersion(Base):
    """Una versión del levantamiento de requisitos de un proyecto.

    El equipo la escribe en `borrador` y la envía; el cliente la aprueba u
    observa entera. Enviada ya no se edita: los cambios van en la siguiente.
    No confundir con `project_requirements`, que son las habilidades que pide
    un proyecto.
    """

    __tablename__ = "requirement_versions"
    __table_args__ = (
        CheckConstraint("status IN ('borrador', 'enviado', 'aprobado', 'observado')", name="status"),
        UniqueConstraint("project_id", "number", name="uq_requirement_versions_number"),
        Index("uq_requirement_versions_abierta", "project_id", unique=True,
              postgresql_where=_ABIERTA, sqlite_where=_ABIERTA),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="borrador")
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_note: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    sent_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class RequirementItem(Base):
    """Un requisito dentro de una versión. `source_note` es interna: el cliente no la recibe."""

    __tablename__ = "requirement_items"
    __table_args__ = (
        CheckConstraint("kind IN ('funcional', 'no_funcional', 'regla', 'fuera')", name="kind"),
        CheckConstraint("priority IN ('imprescindible', 'despues')", name="priority"),
        UniqueConstraint("version_id", "code", name="uq_requirement_items_code"),
        Index("ix_requirement_items_version", "version_id", "position"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    version_id: Mapped[int] = mapped_column(
        ForeignKey("requirement_versions.id", ondelete="CASCADE"), nullable=False
    )
    code: Mapped[str] = mapped_column(String(20), nullable=False)
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str] = mapped_column(String(14), nullable=False, default="imprescindible")
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    source_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
