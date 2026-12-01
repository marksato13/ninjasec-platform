from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base


class BusinessLine(Base):
    """Una línea de negocio de la organización: Ninja Sec, Ninja Cloud, Ninja Dev…

    El ROL dice qué puede hacer alguien; la línea, sobre qué parte del negocio.
    """

    __tablename__ = "business_lines"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_business_lines_org_code"),
        CheckConstraint("family IS NULL OR family IN ('sec', 'dev')", name="ck_business_lines_family"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
    family: Mapped[str | None] = mapped_column(String(10), nullable=True)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class UserLine(Base):
    """Línea asignada a un admin o colaborador. El super_admin las tiene todas sin fila."""

    __tablename__ = "user_lines"
    __table_args__ = (Index("ix_user_lines_line", "line_id"),)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    line_id: Mapped[int] = mapped_column(ForeignKey("business_lines.id"), primary_key=True)


class ClientLine(Base):
    """Línea de un cliente. Puede tener varias."""

    __tablename__ = "client_lines"
    __table_args__ = (Index("ix_client_lines_line", "line_id"),)

    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="CASCADE"), primary_key=True)
    line_id: Mapped[int] = mapped_column(ForeignKey("business_lines.id"), primary_key=True)
