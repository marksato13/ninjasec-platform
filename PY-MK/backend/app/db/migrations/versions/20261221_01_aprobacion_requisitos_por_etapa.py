"""Designación del representante que aprueba los requisitos por proyecto."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_01"
down_revision = "20261220_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("projects") as table:
        table.add_column(sa.Column("requirement_approval_phase", sa.String(20), nullable=True))
        table.add_column(sa.Column("requirement_approver_id", sa.Integer(), nullable=True))
        table.add_column(sa.Column("requirement_approver_since", sa.DateTime(), nullable=True))
        table.create_foreign_key(
            "fk_projects_requirement_approver", "users", ["requirement_approver_id"], ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("projects") as table:
        table.drop_constraint("fk_projects_requirement_approver", type_="foreignkey")
        table.drop_column("requirement_approver_since")
        table.drop_column("requirement_approver_id")
        table.drop_column("requirement_approval_phase")
