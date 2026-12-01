"""Niveles del colaborador: tareas validadas e historial de niveles.

Dos tablas nuevas y vacías. No toca tablas existentes. Bajar borra solo estas dos.

Revision ID: 20261207_01
Revises: 20261206_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261207_01"
down_revision: str | None = "20261206_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "task_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("project_tasks.id", ondelete="SET NULL"), nullable=True, unique=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reviewer_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("difficulty", sa.SmallInteger(), nullable=False),
        sa.Column("quality", sa.SmallInteger(), nullable=False),
        sa.Column("feedback", sa.String(500), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("difficulty BETWEEN 1 AND 3", name="ck_task_reviews_difficulty"),
        sa.CheckConstraint("quality BETWEEN 1 AND 3", name="ck_task_reviews_quality"),
    )
    op.create_index("ix_task_reviews_user", "task_reviews", ["user_id"])
    op.create_table(
        "level_changes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("level", sa.SmallInteger(), nullable=False),
        sa.Column("granted_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("level BETWEEN 1 AND 5", name="ck_level_changes_level"),
    )
    op.create_index("ix_level_changes_user", "level_changes", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_level_changes_user", table_name="level_changes")
    op.drop_table("level_changes")
    op.drop_index("ix_task_reviews_user", table_name="task_reviews")
    op.drop_table("task_reviews")
