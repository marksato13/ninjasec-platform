"""Soluciones: juntan proyectos y posibles clientes parecidos.

Tres tablas nuevas y vacías. No toca tablas existentes. Bajar borra solo estas tres.

Revision ID: 20261208_01
Revises: 20261207_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261208_01"
down_revision: str | None = "20261207_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "solutions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(500), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_solutions_org_name"),
    )
    for tabla, columna, destino in (("solution_projects", "project_id", "projects.id"),
                                    ("solution_leads", "lead_id", "leads.id")):
        op.create_table(
            tabla,
            sa.Column("solution_id", sa.Integer(), sa.ForeignKey("solutions.id", ondelete="CASCADE"), primary_key=True),
            sa.Column(columna, sa.Integer(), sa.ForeignKey(destino, ondelete="CASCADE"), primary_key=True),
        )
        op.create_index(f"ix_{tabla}_{columna[:-3]}", tabla, [columna])


def downgrade() -> None:
    for tabla, columna in (("solution_leads", "lead"), ("solution_projects", "project")):
        op.drop_index(f"ix_{tabla}_{columna}", table_name=tabla)
        op.drop_table(tabla)
    op.drop_table("solutions")
