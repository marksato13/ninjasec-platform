"""13-P-07. Conserva la identidad histórica de las cuentas retiradas."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_06"
down_revision = "20261222_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("archived_at", sa.DateTime(), nullable=True))
    op.add_column("users", sa.Column("archived_email_digest", sa.String(64), nullable=True))
    op.create_index("ix_users_archived_email_digest", "users", ["archived_email_digest"])


def downgrade() -> None:
    op.drop_index("ix_users_archived_email_digest", table_name="users")
    op.drop_column("users", "archived_email_digest")
    op.drop_column("users", "archived_at")
