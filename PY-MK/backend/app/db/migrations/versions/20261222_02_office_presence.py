"""Oficina virtual: presencia de cada persona

Revision ID: 20261222_02
Revises: 20261222_01
Create Date: 2026-12-15

Tabla aparte y no columnas en `users` porque el ritmo de cambio es otro: el
estado se toca varias veces al día y el usuario casi nunca. Mezclarlos
obligaría a escribir en la fila del usuario en cada cambio de estado, con el
bloqueo que eso arrastra.

Una fila por persona. Quien no la tiene todavía no ha entrado a la oficina:
se dibuja con los valores por defecto y la fila nace cuando edita algo.
"""

import sqlalchemy as sa
from alembic import op

revision = "20261222_02"
down_revision = "20261222_01"
branch_labels = None
depends_on = None


def _existe(tabla: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(tabla)


def upgrade() -> None:
    if _existe("office_presences"):
        return
    op.create_table(
        "office_presences",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="ausente"),
        sa.Column("device_kind", sa.String(20), nullable=False, server_default="ninguno"),
        sa.Column("device_label", sa.String(60), nullable=True),
        sa.Column("tools", sa.String(120), nullable=False, server_default=""),
        sa.Column("outfit_color", sa.String(7), nullable=False, server_default="#3b82f6"),
        sa.Column("hair_color", sa.String(7), nullable=False, server_default="#2b1d12"),
        sa.Column("seat", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", name="uq_office_presences_user"),
    )
    op.create_index("ix_office_presences_organization_id", "office_presences", ["organization_id"])


def downgrade() -> None:
    if _existe("office_presences"):
        op.drop_index("ix_office_presences_organization_id", table_name="office_presences")
        op.drop_table("office_presences")
