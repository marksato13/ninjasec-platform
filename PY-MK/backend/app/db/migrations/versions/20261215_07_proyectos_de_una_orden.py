"""Proyectos que abarca una orden de trabajo.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261215_07
Revises: 20261215_05
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_07"
down_revision: str | None = "20261215_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "work_order_projects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("work_order_id", sa.Integer(), sa.ForeignKey("work_orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("work_order_id", "project_id", name="uq_work_order_projects"),
    )
    op.create_index("ix_work_order_projects_project", "work_order_projects", ["project_id"])


def downgrade() -> None:
    op.drop_table("work_order_projects")
