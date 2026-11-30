"""Ficha técnica del sistema: metodología, flujo de ramas y decisión del stack.

Tres columnas opcionales en `client_systems`; no cambia datos. Bajar borra solo esas tres.

Revision ID: 20261205_01
Revises: 20261204_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261205_01"
down_revision: str | None = "20261204_01"
branch_labels = None
depends_on = None

_T = "client_systems"


def upgrade() -> None:
    op.add_column(_T, sa.Column("methodology", sa.String(20), nullable=True))
    op.add_column(_T, sa.Column("branch_flow", sa.String(20), nullable=True))
    op.add_column(_T, sa.Column("decision_url", sa.String(500), nullable=True))
    op.create_check_constraint(
        "ck_client_systems_methodology", _T, "methodology IS NULL OR methodology IN ('kanban', 'scrum', 'por_fases')"
    )
    op.create_check_constraint(
        "ck_client_systems_branch_flow", _T, "branch_flow IS NULL OR branch_flow IN ('gitflow', 'trunk')"
    )


def downgrade() -> None:
    for nombre in ("ck_client_systems_branch_flow", "ck_client_systems_methodology"):
        op.drop_constraint(nombre, _T, type_="check")
    for columna in ("decision_url", "branch_flow", "methodology"):
        op.drop_column(_T, columna)
