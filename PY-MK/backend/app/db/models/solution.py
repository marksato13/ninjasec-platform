from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class Solution(Base):
    """Un tipo de solución que se repite: portafolios para arquitectos, automatización…

    Junta proyectos (de la misma empresa o de varias) y posibles clientes.
    """

    __tablename__ = "solutions"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_solutions_org_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class SolutionProject(Base):
    __tablename__ = "solution_projects"
    __table_args__ = (Index("ix_solution_projects_project", "project_id"),)

    solution_id: Mapped[int] = mapped_column(ForeignKey("solutions.id", ondelete="CASCADE"), primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)


class SolutionLead(Base):
    __tablename__ = "solution_leads"
    __table_args__ = (Index("ix_solution_leads_lead", "lead_id"),)

    solution_id: Mapped[int] = mapped_column(ForeignKey("solutions.id", ondelete="CASCADE"), primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), primary_key=True)
