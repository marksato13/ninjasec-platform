"""Catálogo de equipos y comprobantes de confirmación."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_02"
down_revision = "20261221_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "project_teams",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("user_ids", sa.JSON(), nullable=False),
    )
    op.create_index("ix_project_teams_organization_id", "project_teams", ["organization_id"])
    op.create_table(
        "project_team_confirmations",
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("actor_id", sa.Integer(), primary_key=True),
        sa.Column("request_id", sa.String(36), primary_key=True),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("added_user_ids", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("project_team_confirmations")
    op.drop_index("ix_project_teams_organization_id", table_name="project_teams")
    op.drop_table("project_teams")
