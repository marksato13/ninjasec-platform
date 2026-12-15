from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base

# Lo que alguien puede estar haciendo. Es una lista corta a propósito: la
# oficina sirve para ver de un vistazo quién está en qué, y con veinte
# estados deja de leerse de un vistazo.
ESTADOS = ("programando", "proyectos", "formacion", "reunion", "jugando", "descansando", "ausente")

# El tipo decide qué se dibuja en el escritorio. La etiqueta es texto libre
# —"ThinkPad X1 Carbon"— porque el modelo exacto importa para el inventario
# pero no cambia el dibujo.
EQUIPOS = ("thinkpad", "macbook", "torre", "ninguno")

# Las herramientas con las que trabaja. Varias por persona: quien automatiza
# con Claude también revisa con Codex, y obligar a elegir una falsearía el
# reparto real.
HERRAMIENTAS = ("claude", "codex", "opencode", "automatiza")


class OfficePresence(Base):
    """Cómo se ve y qué hace una persona en la oficina virtual.

    Va en su propia tabla y no en `users` porque cambia con otro ritmo: el
    estado se toca varias veces al día y el usuario casi nunca. Mezclarlos
    obligaría a escribir en la fila del usuario en cada cambio de estado.

    Una fila por persona (`uq_office_presences_user`). Quien no la tiene
    todavía no ha entrado a la oficina: se le dibuja con los valores por
    defecto y la fila se crea cuando edita algo.
    """

    __tablename__ = "office_presences"
    __table_args__ = (UniqueConstraint("user_id", name="uq_office_presences_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ausente")
    """Uno de ESTADOS. Se valida en el esquema, no con un enum de base de
    datos: añadir un estado no deberia pedir una migración."""

    device_kind: Mapped[str] = mapped_column(String(20), nullable=False, default="ninguno")
    device_label: Mapped[str | None] = mapped_column(String(60), nullable=True)

    tools: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    """Claves de HERRAMIENTAS separadas por comas. Vacío es «ninguna»."""

    outfit_color: Mapped[str] = mapped_column(String(7), nullable=False, default="#3b82f6")
    hair_color: Mapped[str] = mapped_column(String(7), nullable=False, default="#2b1d12")

    seat: Mapped[int | None] = mapped_column(nullable=True)
    """Puesto fijo en la planta. NULL reparte por orden de llegada."""

    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)
