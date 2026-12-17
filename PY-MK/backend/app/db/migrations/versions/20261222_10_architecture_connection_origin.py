"""Identifica las relaciones sincronizadas sin alterar las relaciones manuales."""

import sqlalchemy as sa
from alembic import op

revision = "20261222_10"
down_revision = "20261222_09"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("architecture_relationships") as batch:
        batch.add_column(sa.Column("source_connection_id", sa.Integer(), nullable=True))
        batch.create_unique_constraint("uq_arch_relationship_connection", ["model_id", "source_connection_id"])


def downgrade() -> None:
    with op.batch_alter_table("architecture_relationships") as batch:
        batch.drop_constraint("uq_arch_relationship_connection", type_="unique")
        batch.drop_column("source_connection_id")
