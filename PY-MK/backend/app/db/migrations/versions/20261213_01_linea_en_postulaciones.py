"""Línea de negocio en las postulaciones.

Una columna que admite nulo: las que ya existen quedan sin línea y las sigue viendo
solo quien lo ve todo.

Revision ID: 20261213_01
Revises: 20261212_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261213_01"
down_revision: str | None = "20261212_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("job_applications", sa.Column("line_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_job_applications_line_id", "job_applications", "business_lines", ["line_id"], ["id"])
    op.create_index("ix_job_applications_line_id", "job_applications", ["line_id"])


def downgrade() -> None:
    op.drop_index("ix_job_applications_line_id", table_name="job_applications")
    op.drop_constraint("fk_job_applications_line_id", "job_applications", type_="foreignkey")
    op.drop_column("job_applications", "line_id")
