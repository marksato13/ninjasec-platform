"""Accesos por nivel, por línea y permisos finos (37-P).

Añade `level` a los ajustes por persona (las filas que ya había quedan en `none`,
que es lo que significaban) y dos tablas nuevas. No borra ni cambia ningún dato.

Revision ID: 20261220_01
Revises: 20261219_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261220_01"
down_revision: str | None = "20261219_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("user_module_blocks") as b:
        b.add_column(sa.Column("level", sa.String(10), nullable=False, server_default="none"))
        b.create_check_constraint("ck_user_module_blocks_level", "level IN ('none', 'read', 'write')")
    op.create_table(
        "line_module_policies",
        sa.Column("line_id", sa.Integer(), sa.ForeignKey("business_lines.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("module", sa.String(40), primary_key=True),
        sa.Column("level", sa.String(10), nullable=False),
        sa.CheckConstraint("level IN ('none', 'read')", name="ck_line_module_policies_level"),
    )
    op.create_table(
        "user_capabilities",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("capability", sa.String(60), primary_key=True),
        sa.Column("granted", sa.Boolean(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("user_capabilities")
    op.drop_table("line_module_policies")
    # Un ajuste de `read` o `write` no existía antes: se pierde para no apagar el módulo sin querer.
    op.execute("DELETE FROM user_module_blocks WHERE level <> 'none'")
    with op.batch_alter_table("user_module_blocks") as b:
        b.drop_constraint("ck_user_module_blocks_level", type_="check")
        b.drop_column("level")
