from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class ProjectPhase(Base):
    """Cómo se ve y cuánto pesa una etapa en UN proyecto.

    Las claves siguen siendo las cinco de `app/core/fases.py` (el plan, las tareas y las
    plantillas las usan para ordenar y comparar). Lo que cambia por proyecto es el nombre,
    la descripción, si la etapa aplica, su peso en el avance total y su porcentaje.

    Porcentaje: lo puesto a mano (`percent`) gana a lo leído del repositorio
    (`repo_percent`); sin ninguno de los dos se calcula con el plan y las tareas.
    Un proyecto sin filas usa las etapas de su línea, como antes.
    """

    __tablename__ = "project_phases"
    __table_args__ = (
        UniqueConstraint("project_id", "key", name="uq_project_phases_key"),
        CheckConstraint("key IN ('diagnostico', 'planificacion', 'implementacion', 'transferencia', 'acompanamiento')",
                        name="key"),
        CheckConstraint("weight BETWEEN 0 AND 10", name="weight"),
        CheckConstraint("percent IS NULL OR percent BETWEEN 0 AND 100", name="percent"),
        CheckConstraint("repo_percent IS NULL OR repo_percent BETWEEN 0 AND 100", name="repo_percent"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    key: Mapped[str] = mapped_column(String(20), nullable=False)
    label: Mapped[str] = mapped_column(String(60), nullable=False)
    description: Mapped[str | None] = mapped_column(String(200), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    weight: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    repo_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    repo_synced_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
