"""13-P-06. Recuperación de cuenta por correo y códigos personales."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_05"
down_revision = "20261222_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "account_recovery",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_account_recovery_user_id", "account_recovery", ["user_id"])


def downgrade() -> None:
    op.drop_table("account_recovery")
