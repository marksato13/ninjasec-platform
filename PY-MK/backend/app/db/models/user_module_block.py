from __future__ import annotations

from datetime import date

from sqlalchemy import CheckConstraint, Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserModuleBlock(Base):
    """Ajuste personal del nivel de una persona en un módulo (37-P). Sin fila, mandan su rol y sus líneas.

    El nombre viene de cuando solo se podía apagar: las filas antiguas quedan en `none`.
    """

    __tablename__ = "user_module_blocks"
    __table_args__ = (CheckConstraint("level IN ('none', 'read', 'write')", name="ck_user_module_blocks_level"),)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    module: Mapped[str] = mapped_column(String(40), primary_key=True)
    level: Mapped[str] = mapped_column(String(10), nullable=False, default="none", server_default="none")
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
