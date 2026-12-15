from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base

# Lo que alguien puede estar haciendo. Es una lista corta a propósito: la
# oficina sirve para ver de un vistazo quién está en qué, y con veinte
# estados deja de leerse de un vistazo.
ESTADOS = ("programando", "proyectos", "formacion", "reunion", "jugando", "descansando", "conectado", "ausente")

# Lo que se puede elegir a mano. `auto` no es un estado: es decir «dedúcelo de
# lo que esté haciendo». Es el valor por defecto, porque un estado que hay que
# acordarse de cambiar acaba mintiendo a las dos horas.
#
# `conectado` y `ausente` no se eligen: salen de que haya o no latido.
ELEGIBLES = ("auto", "programando", "proyectos", "formacion", "reunion", "jugando", "descansando")

# Cuánto aguanta un latido antes de que a esa persona se la dé por fuera.
# Tres minutos: más corto parpadea con cualquier bache de red, más largo deja
# en la planta a quien cerró el portátil hace rato.
VENTANA_PRESENCIA = timedelta(minutes=3)

# De qué pantalla sale qué estado. Se mira por prefijo y gana el más largo,
# así `/dashboard/projects/7` cae en proyectos sin tener que enumerarla.
#
# Deliberadamente NO se guarda por dónde pasó nadie: el latido sobrescribe el
# instante anterior y no deja rastro. La oficina dice quién está ahora, no
# dónde estuvo cada quien esta semana.
RUTAS: tuple[tuple[str, str], ...] = (
    ("/dashboard/projects", "proyectos"),
    ("/dashboard/ideas", "proyectos"),
    ("/dashboard/work-orders", "proyectos"),
    ("/portal/projects", "proyectos"),
    ("/dashboard/formacion", "formacion"),
    ("/dashboard/study", "formacion"),
    ("/dashboard/mis-tareas", "programando"),
    ("/dashboard/panel-dev", "programando"),
    ("/dashboard/ninja-dev", "programando"),
    ("/dashboard/despliegues", "programando"),
    ("/dashboard/sistemas", "programando"),
)


def estado_de_ruta(ruta: str | None) -> str:
    """La pantalla en la que está, traducida a lo que está haciendo.

    Lo que no reconoce es `conectado`: está en la oficina y no se inventa en
    qué. Decir «programando» porque alguien abrió los ajustes sería peor que
    no decir nada.
    """
    if not ruta:
        return "conectado"
    mejor = ""
    salida = "conectado"
    for prefijo, estado in RUTAS:
        if ruta.startswith(prefijo) and len(prefijo) > len(mejor):
            mejor, salida = prefijo, estado
    return salida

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

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="auto")
    """Lo que la persona eligió a mano, o `auto` para que se deduzca.

    Lo manual gana siempre: si alguien se pone «descansando», ninguna pantalla
    que abra lo cambia. Sin esa regla no se podría decir «no me molestes».

    Se valida en el esquema, no con un enum de base de datos: añadir un estado
    no deberia pedir una migración."""

    auto_status: Mapped[str] = mapped_column(String(20), nullable=False, default="conectado")
    """Lo que se dedujo del último latido. Se sobrescribe, no se acumula."""

    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    """Cuándo llegó el último latido.

    Es un solo instante que se pisa a sí mismo, no un registro de actividad, y
    no sale por la API: sirve para decidir si alguien está en la planta ahora,
    no para contar cuánto tiempo lleva nadie conectado."""

    device_kind: Mapped[str] = mapped_column(String(20), nullable=False, default="ninguno")
    device_label: Mapped[str | None] = mapped_column(String(60), nullable=True)

    tools: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    """Claves de HERRAMIENTAS separadas por comas. Vacío es «ninguna»."""

    outfit_color: Mapped[str] = mapped_column(String(7), nullable=False, default="#3b82f6")
    hair_color: Mapped[str] = mapped_column(String(7), nullable=False, default="#2b1d12")

    seat: Mapped[int | None] = mapped_column(nullable=True)
    """Puesto fijo en la planta. NULL reparte por orden de llegada."""

    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    @property
    def estado_efectivo(self) -> str:
        """Lo que se dibuja en la planta.

        El orden importa y es este: lo que la persona fijó a mano gana sobre
        todo lo demás; si no fijó nada, manda el latido; y sin latido reciente
        está fuera, diga lo que diga la última pantalla que abrió.

        Un estado manual sobrevive a que cierres el portátil, y eso es a
        propósito: si alguien se puso «en reunión» y se va a la reunión, la
        planta debe seguir diciendo que está en una reunión.
        """
        if self.status != "auto":
            return self.status
        if self.last_seen_at is None or utcnow() - self.last_seen_at > VENTANA_PRESENCIA:
            return "ausente"
        return self.auto_status
