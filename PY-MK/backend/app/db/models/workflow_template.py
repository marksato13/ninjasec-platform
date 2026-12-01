from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class WorkflowTemplateVersion(Base):
    """Una versión del procedimiento de un servicio.

    Publicada ya no cambia: los cambios van en la siguiente versión. Los proyectos
    copian sus pasos, así que una versión nueva no altera los que están en marcha.
    """

    __tablename__ = "workflow_template_versions"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published', 'retired')", name="status"),
        CheckConstraint("formality IN ('basica', 'media', 'alta')", name="formality"),
        UniqueConstraint("organization_id", "code", "version", name="uq_workflow_template_versions"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    # Vacío: sirve para cualquier servicio. Un servicio en uso no se borra: cambiaría una versión publicada.
    service_id: Mapped[int | None] = mapped_column(ForeignKey("services.id"), nullable=True)
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str | None] = mapped_column(String(300), nullable=True)
    formality: Mapped[str] = mapped_column(String(8), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class WorkflowTemplateStep(Base):
    __tablename__ = "workflow_template_steps"
    __table_args__ = (UniqueConstraint("template_version_id", "code", name="uq_workflow_template_steps"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    template_version_id: Mapped[int] = mapped_column(
        ForeignKey("workflow_template_versions.id", ondelete="CASCADE"), nullable=False
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    phase: Mapped[str] = mapped_column(String(20), nullable=False)
    required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    closure_rule: Mapped[str] = mapped_column(String(300), nullable=False)
    evidence: Mapped[str | None] = mapped_column(String(300), nullable=True)
