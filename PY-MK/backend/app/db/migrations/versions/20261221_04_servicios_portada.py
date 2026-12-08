"""Añade la selección y los medios editoriales al catálogo existente."""

from alembic import op
import sqlalchemy as sa

revision = "20261221_04"
down_revision = "20261221_03"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("services", sa.Column("homepage_position", sa.Integer(), nullable=True))
    op.add_column("services", sa.Column("homepage_media", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("services", "homepage_media")
    op.drop_column("services", "homepage_position")
