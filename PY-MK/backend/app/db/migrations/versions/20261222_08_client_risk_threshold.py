"""Agrega un umbral de riesgo opcional por cliente."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_08"
down_revision = "20261222_07"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("clients") as batch:
        batch.add_column(sa.Column("risk_threshold", sa.Integer(), nullable=True))
        batch.create_check_constraint(op.f("ck_clients_risk_threshold"), "risk_threshold BETWEEN 1 AND 25")


def downgrade() -> None:
    with op.batch_alter_table("clients") as batch:
        batch.drop_constraint(op.f("ck_clients_risk_threshold"), type_="check")
        batch.drop_column("risk_threshold")
