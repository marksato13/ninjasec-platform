"""Ideas de proyecto.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261214_01
Revises: 20261213_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261214_01"
down_revision: str | None = "20261213_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_ideas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("line_id", sa.Integer(), sa.ForeignKey("business_lines.id"), nullable=True),
        sa.Column("service_id", sa.Integer(), sa.ForeignKey("services.id", ondelete="SET NULL"), nullable=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("problem", sa.String(1000), nullable=True),
        sa.Column("stack", sa.String(500), nullable=True),
        sa.Column("prompt", sa.Text(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="new"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_project_ideas_org", "project_ideas", ["organization_id"])
    op.create_index("ix_project_ideas_line_id", "project_ideas", ["line_id"])
    op.create_index("ix_project_ideas_project", "project_ideas", ["project_id"])


def downgrade() -> None:
    op.drop_table("project_ideas")
