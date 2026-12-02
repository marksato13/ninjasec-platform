"""Repositorios de un proyecto.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261215_01
Revises: 20261214_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_01"
down_revision: str | None = "20261214_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_repositories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("url", sa.String(500), nullable=False),
        sa.Column("template_code", sa.String(40), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("project_id", "url", name="uq_project_repositories_url"),
    )
    op.create_index("ix_project_repositories_organization_id", "project_repositories", ["organization_id"])


def downgrade() -> None:
    op.drop_table("project_repositories")
