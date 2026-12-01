"""Evidencias de un proyecto.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261215_05
Revises: 20261215_04
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_05"
down_revision: str | None = "20261215_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_evidence",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(14), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("url", sa.String(500), nullable=False),
        sa.Column("tool", sa.String(40), nullable=True),
        sa.Column("requirement_code", sa.String(20), nullable=True),
        sa.Column("client_visible", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('levantamiento', 'requisitos', 'prototipo', 'diseno', 'codigo', 'pruebas', 'despliegue', 'entrega')",
            name="kind",
        ),
    )
    op.create_index("ix_project_evidence_organization_id", "project_evidence", ["organization_id"])
    op.create_index("ix_project_evidence_project_id", "project_evidence", ["project_id"])


def downgrade() -> None:
    op.drop_table("project_evidence")
