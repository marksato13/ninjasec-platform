"""Levantamiento de requisitos por versiones.

Dos tablas nuevas; no toca ninguna existente. Bajar borra solo esas dos.

Revision ID: 20261204_01
Revises: 20261203_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261204_01"
down_revision: str | None = "20261203_01"
branch_labels = None
depends_on = None

_V = "requirement_versions"
_I = "requirement_items"


def upgrade() -> None:
    op.create_table(
        _V,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("client_note", sa.String(1000), nullable=True),
        sa.Column("sent_at", sa.DateTime(), nullable=True),
        sa.Column("sent_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("decided_at", sa.DateTime(), nullable=True),
        sa.Column("decided_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('borrador', 'enviado', 'aprobado', 'observado')", name="status"),
        sa.UniqueConstraint("project_id", "number", name="uq_requirement_versions_number"),
    )
    op.create_index(f"ix_{_V}_organization_id", _V, ["organization_id"])
    op.create_index(
        "uq_requirement_versions_abierta", _V, ["project_id"], unique=True,
        postgresql_where=sa.text("status IN ('borrador', 'enviado')"),
    )
    op.create_table(
        _I,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("version_id", sa.Integer(), sa.ForeignKey(f"{_V}.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(20), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("priority", sa.String(14), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("source_note", sa.String(500), nullable=True),
        sa.CheckConstraint("kind IN ('funcional', 'no_funcional', 'regla', 'fuera')", name="kind"),
        sa.CheckConstraint("priority IN ('imprescindible', 'despues')", name="priority"),
        sa.UniqueConstraint("version_id", "code", name="uq_requirement_items_code"),
    )
    op.create_index(f"ix_{_I}_organization_id", _I, ["organization_id"])
    op.create_index(f"ix_{_I}_version", _I, ["version_id", "position"])


def downgrade() -> None:
    op.drop_table(_I)
    op.drop_table(_V)
