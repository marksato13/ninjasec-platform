"""Procedimientos versionados y sus pasos.

Solo crea tablas nuevas: no toca datos existentes.

Revision ID: 20261215_03
Revises: 20261215_02
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_03"
down_revision: str | None = "20261215_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "workflow_template_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("service_id", sa.Integer(), sa.ForeignKey("services.id", ondelete="SET NULL"), nullable=True),
        sa.Column("code", sa.String(40), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(300), nullable=True),
        sa.Column("formality", sa.String(8), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('draft', 'published', 'retired')", name="status"),
        sa.CheckConstraint("formality IN ('basica', 'media', 'alta')", name="formality"),
        sa.UniqueConstraint("organization_id", "code", "version", name="uq_workflow_template_versions"),
    )
    op.create_index("ix_workflow_template_versions_organization_id", "workflow_template_versions", ["organization_id"])
    op.create_table(
        "workflow_template_steps",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("template_version_id", sa.Integer(),
                  sa.ForeignKey("workflow_template_versions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(40), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("phase", sa.String(20), nullable=False),
        sa.Column("required", sa.Boolean(), nullable=False),
        sa.Column("closure_rule", sa.String(300), nullable=False),
        sa.Column("evidence", sa.String(300), nullable=True),
        sa.UniqueConstraint("template_version_id", "code", name="uq_workflow_template_steps"),
    )
    op.create_index("ix_workflow_template_steps_organization_id", "workflow_template_steps", ["organization_id"])


def downgrade() -> None:
    op.drop_table("workflow_template_steps")
    op.drop_table("workflow_template_versions")
