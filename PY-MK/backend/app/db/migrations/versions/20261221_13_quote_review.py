"""Revisión interna de borradores. Los topes comienzan desactivados."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_13"
down_revision = "20261221_12"
branch_labels = None
depends_on = None


def upgrade():
    for currency in ("pen", "usd"):
        op.add_column("organization_alert_thresholds", sa.Column(f"quote_limit_{currency}", sa.Numeric(12, 2)))
    op.add_column("quotes", sa.Column("review_revision", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("quotes", sa.Column("review_state", sa.String(20), nullable=False, server_default="idle"))
    op.add_column("quotes", sa.Column("review_note", sa.String(500)))
    if op.get_bind().dialect.name == "sqlite":
        # SQLite admite la referencia en la columna, pero no ALTER TABLE ADD CONSTRAINT.
        op.execute("ALTER TABLE quotes ADD COLUMN edited_by INTEGER REFERENCES users(id)")
    else:
        op.add_column("quotes", sa.Column("edited_by", sa.Integer(), sa.ForeignKey("users.id")))


def downgrade():
    for column in ("edited_by", "review_note", "review_state", "review_revision"):
        op.drop_column("quotes", column)
    for currency in ("pen", "usd"):
        op.drop_column("organization_alert_thresholds", f"quote_limit_{currency}")
