"""Vigencia inclusiva de ajustes de permisos individuales en hora de Lima."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_15"
down_revision = "20261221_14"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("user_capabilities", sa.Column("expires_on", sa.Date(), nullable=True))


def downgrade():
    op.drop_column("user_capabilities", "expires_on")
