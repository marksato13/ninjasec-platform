"""Pedidos de acceso a un repositorio del proyecto.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261217_01
Revises: 20261216_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261217_01"
down_revision: str | None = "20261216_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "repository_access_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("repository_id", sa.Integer(), sa.ForeignKey("project_repositories.id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("requested_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("github_user", sa.String(39), nullable=False),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("resolved_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('pendiente', 'concedido', 'rechazado')",
                           name="status"),
    )
    op.create_index("ix_repository_access_requests_organization_id", "repository_access_requests", ["organization_id"])
    op.create_index("ix_repository_access_requests_project_id", "repository_access_requests", ["project_id"])
    op.create_index("uq_repository_access_pending", "repository_access_requests", ["repository_id", "requested_by"],
                    unique=True, postgresql_where=sa.text("status = 'pendiente'"),
                    sqlite_where=sa.text("status = 'pendiente'"))


def downgrade() -> None:
    op.drop_table("repository_access_requests")
