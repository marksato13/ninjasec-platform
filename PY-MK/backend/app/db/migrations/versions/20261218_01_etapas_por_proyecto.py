"""Etapas por proyecto: nombre, peso y porcentaje propios de cada proyecto.

Solo crea una tabla nueva: no toca datos existentes. Un proyecto sin filas sigue
usando las etapas de su línea.

Revision ID: 20261218_01
Revises: 20261217_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261218_01"
down_revision: str | None = "20261217_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_phases",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.String(20), nullable=False),
        sa.Column("label", sa.String(60), nullable=False),
        sa.Column("description", sa.String(200), nullable=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("weight", sa.Integer(), nullable=False),
        sa.Column("percent", sa.Integer(), nullable=True),
        sa.Column("repo_percent", sa.Integer(), nullable=True),
        sa.Column("repo_synced_at", sa.DateTime(), nullable=True),
        sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("project_id", "key", name="uq_project_phases_key"),
        sa.CheckConstraint("key IN ('diagnostico', 'planificacion', 'implementacion', 'transferencia', "
                           "'acompanamiento')", name="key"),
        sa.CheckConstraint("weight BETWEEN 0 AND 10", name="weight"),
        sa.CheckConstraint("percent IS NULL OR percent BETWEEN 0 AND 100", name="percent"),
        sa.CheckConstraint("repo_percent IS NULL OR repo_percent BETWEEN 0 AND 100", name="repo_percent"),
    )
    op.create_index("ix_project_phases_organization_id", "project_phases", ["organization_id"])
    op.create_index("ix_project_phases_project_id", "project_phases", ["project_id"])


def downgrade() -> None:
    op.drop_table("project_phases")
