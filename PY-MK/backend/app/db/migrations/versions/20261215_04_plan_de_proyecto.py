"""Plan de un proyecto y sus pasos.

Solo crea tablas nuevas: no toca datos existentes.

Revision ID: 20261215_04
Revises: 20261215_03
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_04"
down_revision: str | None = "20261215_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_plans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id"), nullable=False),
        sa.Column("template_version_id", sa.Integer(), sa.ForeignKey("workflow_template_versions.id"), nullable=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("formality_level", sa.String(8), nullable=False),
        sa.Column("edit_version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("approved_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("approved_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('draft', 'approved', 'superseded')", name="status"),
        sa.CheckConstraint("formality_level IN ('basica', 'media', 'alta')", name="formality"),
        sa.UniqueConstraint("project_id", "revision", name="uq_project_plans_revision"),
    )
    op.create_index("ix_project_plans_organization_id", "project_plans", ["organization_id"])
    for estado in ("draft", "approved"):
        op.create_index(f"uq_project_plans_{estado}", "project_plans", ["project_id"], unique=True,
                        postgresql_where=sa.text(f"status = '{estado}'"), sqlite_where=sa.text(f"status = '{estado}'"))
    op.create_table(
        "project_plan_steps",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("plan_id", sa.Integer(), sa.ForeignKey("project_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("template_step_id", sa.Integer(), sa.ForeignKey("workflow_template_steps.id"), nullable=True),
        sa.Column("origin_step_id", sa.Integer(), sa.ForeignKey("project_plan_steps.id"), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("phase", sa.String(20), nullable=False),
        sa.Column("required", sa.Boolean(), nullable=False),
        sa.Column("closure_rule", sa.String(300), nullable=False),
        sa.Column("evidence", sa.String(300), nullable=True),
        sa.Column("owner_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("due_at", sa.Date(), nullable=True),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("blocked_reason", sa.String(500), nullable=True),
        sa.Column("exception_reason", sa.String(500), nullable=True),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("evidence_doc_id", sa.Integer(), sa.ForeignKey("project_docs.id"), nullable=True),
        sa.Column("evidence_ref", sa.String(500), nullable=True),
        sa.Column("closed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("closed_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("status IN ('pending', 'in_progress', 'blocked', 'done', 'skipped')", name="status"),
    )
    op.create_index("ix_project_plan_steps_organization_id", "project_plan_steps", ["organization_id"])
    op.create_index("ix_project_plan_steps_plan", "project_plan_steps", ["plan_id", "position"])


def downgrade() -> None:
    op.drop_table("project_plan_steps")
    op.drop_table("project_plans")
