"""Oficina virtual: el estado sale de lo que la persona está haciendo

Revision ID: 20261222_03
Revises: 20261222_02
Create Date: 2026-12-15

Hasta ahora el estado se elegía a mano, y un estado que hay que acordarse de
cambiar miente a las dos horas. Se añaden dos columnas:

- `auto_status`: lo que se deduce de la pantalla en la que está.
- `last_seen_at`: cuándo llegó el último latido.

`last_seen_at` es un instante que se pisa a sí mismo, no un historial: no se
guarda por dónde pasó nadie ni cuánto tiempo estuvo. Sirve solo para decidir
si a alguien se le dibuja en la planta ahora mismo.

`status` pasa a significar «lo que la persona fijó a mano», con `auto` como
valor por defecto para decir «dedúcelo». Las filas que existían tenían
`ausente`, que seguiría siendo manual y las dejaría fuera para siempre: se
migran a `auto`.
"""

import sqlalchemy as sa
from alembic import op

revision = "20261222_03"
down_revision = "20261222_02"
branch_labels = None
depends_on = None


def _columnas() -> set[str]:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("office_presences"):
        return set()
    return {c["name"] for c in inspector.get_columns("office_presences")}


def _cambiar_defecto(valor: str) -> None:
    """Cambia el valor por defecto de `status`, donde se pueda.

    SQLite no tiene `ALTER COLUMN ... SET DEFAULT`: cambiarlo exigiría copiar
    la tabla entera. No merece la pena, porque el valor por defecto que acaba
    importando lo pone el modelo al crear la fila, no la base. En producción es
    Postgres y ahí sí queda coherente, que es donde alguien podría insertar
    saltándose el modelo.
    """
    if op.get_bind().dialect.name == "sqlite":
        return
    op.alter_column("office_presences", "status", server_default=valor)


def upgrade() -> None:
    existentes = _columnas()
    if not existentes:
        return
    if "auto_status" not in existentes:
        op.add_column(
            "office_presences",
            sa.Column("auto_status", sa.String(20), nullable=False, server_default="conectado"),
        )
    if "last_seen_at" not in existentes:
        op.add_column("office_presences", sa.Column("last_seen_at", sa.DateTime(), nullable=True))

    op.execute("UPDATE office_presences SET status = 'auto' WHERE status = 'ausente'")
    _cambiar_defecto("auto")


def downgrade() -> None:
    existentes = _columnas()
    if not existentes:
        return
    op.execute("UPDATE office_presences SET status = 'ausente' WHERE status = 'auto'")
    _cambiar_defecto("ausente")
    if "last_seen_at" in existentes:
        op.drop_column("office_presences", "last_seen_at")
    if "auto_status" in existentes:
        op.drop_column("office_presences", "auto_status")
