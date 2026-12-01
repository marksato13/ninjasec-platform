"""Qué requisitos comprueba cada caso de aceptación.

Solo crea una tabla nueva: no toca datos existentes.

Revision ID: 20261215_02
Revises: 20261215_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_02"
down_revision: str | None = "20261215_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "acceptance_case_requirements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("case_id", sa.Integer(), sa.ForeignKey("acceptance_cases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("requirement_code", sa.String(20), nullable=False),
        sa.UniqueConstraint("case_id", "requirement_code", name="uq_acceptance_case_requirements"),
    )
    op.create_index("ix_acceptance_case_requirements_organization_id", "acceptance_case_requirements", ["organization_id"])


def downgrade() -> None:
    op.drop_table("acceptance_case_requirements")
