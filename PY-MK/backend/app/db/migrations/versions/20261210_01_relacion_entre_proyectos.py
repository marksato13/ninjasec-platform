"""Relación entre proyectos, y razón social y RUC del cliente.

Una tabla nueva y dos columnas que admiten nulo. No cambia ningún dato.

Revision ID: 20261210_01
Revises: 20261209_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261210_01"
down_revision: str | None = "20261209_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("clients", sa.Column("legal_name", sa.String(200), nullable=True))
    op.add_column("clients", sa.Column("tax_id", sa.String(11), nullable=True))
    op.create_table(
        "project_links",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("from_project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("to_project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("note", sa.String(255), nullable=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("from_project_id", "to_project_id", "kind", name="uq_project_links"),
        sa.CheckConstraint("from_project_id <> to_project_id", name="ck_project_links_otro"),
    )
    op.create_index("ix_project_links_to", "project_links", ["to_project_id"])


def downgrade() -> None:
    op.drop_index("ix_project_links_to", table_name="project_links")
    op.drop_table("project_links")
    op.drop_column("clients", "tax_id")
    op.drop_column("clients", "legal_name")
