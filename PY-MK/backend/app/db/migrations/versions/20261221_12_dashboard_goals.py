"""Metas individuales de Inicio, acotadas a la identidad y vista vigentes."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_12"
down_revision = "20261221_11"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "dashboard_goals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role_code", sa.String(24), nullable=False),
        sa.Column("metric", sa.String(16), nullable=False),
        sa.Column("scope", sa.String(8), nullable=False),
        sa.Column("target", sa.Integer(), nullable=False),
        sa.UniqueConstraint("organization_id", "user_id", "role_code", "metric", "scope",
                            name="uq_dashboard_goals_identity"),
        sa.CheckConstraint("target BETWEEN 0 AND 999999", name="dashboard_target_range"),
    )


def downgrade():
    op.drop_table("dashboard_goals")
