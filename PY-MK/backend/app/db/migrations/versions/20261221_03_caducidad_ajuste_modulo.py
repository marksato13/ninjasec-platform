"""Fecha de fin opcional para los ajustes personales de módulo."""

from alembic import op
import sqlalchemy as sa

revision = "20261221_03"
down_revision = "20261221_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_module_blocks", sa.Column("expires_on", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("user_module_blocks", "expires_on")
