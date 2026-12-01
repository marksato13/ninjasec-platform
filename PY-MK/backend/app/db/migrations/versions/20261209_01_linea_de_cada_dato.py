"""Línea de cada proyecto, servicio, posible cliente, solicitud, ticket y cliente.

Columnas nuevas que admiten nulo y una tabla nueva. No cambia ningún dato. Bajar
borra solo esa clasificación.

Revision ID: 20261209_01
Revises: 20261208_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_01"
down_revision: str | None = "20261208_01"
branch_labels = None
depends_on = None

TABLAS = ("projects", "services", "leads", "work_requests", "support_tickets")


def upgrade() -> None:
    for t in TABLAS:
        op.add_column(t, sa.Column("line_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{t}_line", t, "business_lines", ["line_id"], ["id"])
        op.create_index(f"ix_{t}_line_id", t, ["line_id"])
    op.create_table(
        "client_lines",
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("clients.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("line_id", sa.Integer(), sa.ForeignKey("business_lines.id"), primary_key=True),
    )
    op.create_index("ix_client_lines_line", "client_lines", ["line_id"])


def downgrade() -> None:
    op.drop_index("ix_client_lines_line", table_name="client_lines")
    op.drop_table("client_lines")
    for t in reversed(TABLAS):
        op.drop_index(f"ix_{t}_line_id", table_name=t)
        op.drop_constraint(f"fk_{t}_line", t, type_="foreignkey")
        op.drop_column(t, "line_id")
