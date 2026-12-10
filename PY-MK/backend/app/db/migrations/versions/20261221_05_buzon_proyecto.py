"""Buzón por proyecto."""

from alembic import op
import sqlalchemy as sa

revision = "20261221_05"
down_revision = "20261221_04"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "project_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("from_team", sa.Boolean(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("project_tasks.id", ondelete="SET NULL"), unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_project_messages_scope", "project_messages", ["organization_id", "project_id", "id"])


def downgrade():
    op.drop_table("project_messages")
