from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class TaskReview(Base):
    """Validación de una tarea hecha. Guarda persona y título: sobrevive a la tarea."""

    __tablename__ = "task_reviews"
    __table_args__ = (
        CheckConstraint("difficulty BETWEEN 1 AND 3", name="ck_task_reviews_difficulty"),
        CheckConstraint("quality BETWEEN 1 AND 3", name="ck_task_reviews_quality"),
        Index("ix_task_reviews_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    task_id: Mapped[int | None] = mapped_column(
        ForeignKey("project_tasks.id", ondelete="SET NULL"), nullable=True, unique=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    difficulty: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    quality: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    feedback: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class LevelChange(Base):
    """Historial de niveles. El nivel actual es la última fila; sin filas, el 1."""

    __tablename__ = "level_changes"
    __table_args__ = (
        CheckConstraint("level BETWEEN 1 AND 5", name="ck_level_changes_level"),
        Index("ix_level_changes_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    level: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    granted_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
