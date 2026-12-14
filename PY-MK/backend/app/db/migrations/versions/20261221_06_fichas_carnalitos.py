"""Completa fichas mínimas de cuentas Carnalito existentes."""

from alembic import op

revision = "20261221_06"
down_revision = "20261221_05"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO collaborator_profiles (user_id, position_title)
        SELECT id, job_title FROM users WHERE role_code = 'COLLABORATOR'
        ON CONFLICT (user_id) DO NOTHING
    """)


def downgrade():
    # Las fichas pueden haberse completado desde el directorio después del alta.
    # Conservarlas evita perder datos y permite repetir el backfill.
    pass
