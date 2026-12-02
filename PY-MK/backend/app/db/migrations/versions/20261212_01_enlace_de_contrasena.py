"""Enlace de contraseña de un solo uso, cambio obligatorio y versión de sesión.

Una tabla nueva y dos columnas con valor por omisión: nadie pierde la sesión ni
queda obligado a cambiar su contraseña.

Revision ID: 20261212_01
Revises: 20261211_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261212_01"
down_revision: str | None = "20261211_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))
    op.create_table(
        "password_links",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("password_links")
    op.drop_column("users", "token_version")
    op.drop_column("users", "must_change_password")
