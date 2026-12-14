"""Acuerdos versionados y repartos confirmados de Alianzas."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_08"
down_revision = "20261221_07"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "alliance_profit_agreements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id"), nullable=False),
        sa.Column("period", sa.String(7), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("terms", sa.JSON(), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=True),
        sa.UniqueConstraint("organization_id", "project_id", "period", "version"),
    )
    op.create_index(
        "uq_alliance_profit_confirmed",
        "alliance_profit_agreements",
        ["organization_id", "project_id", "period"],
        unique=True,
        postgresql_where=sa.text("snapshot IS NOT NULL"),
        sqlite_where=sa.text("snapshot IS NOT NULL"),
    )


def downgrade():
    op.drop_table("alliance_profit_agreements")
