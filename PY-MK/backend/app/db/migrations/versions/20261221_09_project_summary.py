"""Resumen para administradores ajenos al equipo, independiente de la descripción privada."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_09"
down_revision = "20261221_08"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("projects", sa.Column("admin_summary", sa.String(240), nullable=True))


def downgrade():
    op.drop_column("projects", "admin_summary")
