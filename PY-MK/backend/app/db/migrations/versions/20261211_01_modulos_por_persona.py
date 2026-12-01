"""Módulos apagados por persona. Una tabla nueva; no cambia ningún dato.

Revision ID: 20261211_01
Revises: 20261210_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261211_01"
down_revision: str | None = "20261210_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_module_blocks",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("module", sa.String(40), primary_key=True),
    )


def downgrade() -> None:
    op.drop_table("user_module_blocks")
