"""Políticas de acceso por línea y permisos finos por persona (37-P)."""

from __future__ import annotations

from datetime import date

from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LineModulePolicy(Base):
    """Límite de una línea sobre un módulo para sus miembros. Sin fila, la línea no limita."""

    __tablename__ = "line_module_policies"
    __table_args__ = (CheckConstraint("level IN ('none', 'read')", name="ck_line_module_policies_level"),)

    line_id: Mapped[int] = mapped_column(ForeignKey("business_lines.id", ondelete="CASCADE"), primary_key=True)
    module: Mapped[str] = mapped_column(String(40), primary_key=True)
    level: Mapped[str] = mapped_column(String(10), nullable=False)


class UserCapability(Base):
    """Permiso fino concedido (`granted`) o retirado a una persona. Sin fila, manda su rol."""

    __tablename__ = "user_capabilities"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    capability: Mapped[str] = mapped_column(String(60), primary_key=True)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
