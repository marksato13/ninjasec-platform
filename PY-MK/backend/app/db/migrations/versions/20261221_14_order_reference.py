"""Referencia del Excel local, sin cambiar la numeración interna de las órdenes."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_14"
down_revision = "20261221_13"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("work_orders", sa.Column("external_number", sa.String(20), nullable=True))
    op.create_index("uq_work_orders_org_external", "work_orders", ["organization_id", "external_number"], unique=True)


def downgrade():
    op.drop_index("uq_work_orders_org_external", table_name="work_orders")
    op.drop_column("work_orders", "external_number")
