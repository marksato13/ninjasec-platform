"""18-P-05. Fecha opcional de vencimiento de la garantía del equipo."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_04"
down_revision = "20261222_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("warranty_expires_at", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("devices", "warranty_expires_at")
