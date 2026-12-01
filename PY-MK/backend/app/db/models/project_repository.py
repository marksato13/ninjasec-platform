from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class ProjectRepository(Base):
    """Un repositorio donde se trabaja el proyecto. Interno: el cliente no lo ve.

    Al entregar, el sistema (`client_systems.repository_url`) guarda el suyo.
    """

    __tablename__ = "project_repositories"
    __table_args__ = (UniqueConstraint("project_id", "url", name="uq_project_repositories_url"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False)
    template_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    """Estructura que sigue. Sin ella, no se compara."""
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
