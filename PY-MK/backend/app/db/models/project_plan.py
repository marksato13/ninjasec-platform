from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class ProjectPlan(Base):
    """El plan acordado de un proyecto. Copia los pasos de la plantilla: cambiarla no lo altera."""

    __tablename__ = "project_plans"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'approved', 'superseded')", name="status"),
        CheckConstraint("formality_level IN ('basica', 'media', 'alta')", name="formality"),
        UniqueConstraint("project_id", "revision", name="uq_project_plans_revision"),
        Index("uq_project_plans_draft", "project_id", unique=True,
              postgresql_where=text("status = 'draft'"), sqlite_where=text("status = 'draft'")),
        Index("uq_project_plans_approved", "project_id", unique=True,
              postgresql_where=text("status = 'approved'"), sqlite_where=text("status = 'approved'")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), nullable=False)
    template_version_id: Mapped[int | None] = mapped_column(ForeignKey("workflow_template_versions.id"), nullable=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False)
    formality_level: Mapped[str] = mapped_column(String(8), nullable=False)
    # Sube con cada cambio del borrador: quien guarda o aprueba una copia vieja recibe 409.
    edit_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="draft")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)


class ProjectPlanStep(Base):
    __tablename__ = "project_plan_steps"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'in_progress', 'blocked', 'done', 'skipped')", name="status"),
        Index("ix_project_plan_steps_plan", "plan_id", "position"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("project_plans.id", ondelete="CASCADE"), nullable=False)
    template_step_id: Mapped[int | None] = mapped_column(ForeignKey("workflow_template_steps.id"), nullable=True)
    # El paso de la revisión anterior del que viene: al aprobar se trae su avance.
    origin_step_id: Mapped[int | None] = mapped_column(ForeignKey("project_plan_steps.id"), nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    phase: Mapped[str] = mapped_column(String(20), nullable=False)
    required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    closure_rule: Mapped[str] = mapped_column(String(300), nullable=False)
    evidence: Mapped[str | None] = mapped_column(String(300), nullable=True)
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="pending")
    blocked_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    exception_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    evidence_doc_id: Mapped[int | None] = mapped_column(ForeignKey("project_docs.id"), nullable=True)
    # Qué archivo o enlace tenía el documento al cerrar: el documento puede cambiar después.
    evidence_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)
    closed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
