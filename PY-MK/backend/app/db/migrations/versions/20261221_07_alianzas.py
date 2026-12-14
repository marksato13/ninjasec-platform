"""Persistencia de la primera entrega de Alianzas."""

import sqlalchemy as sa
from alembic import op

revision = "20261221_07"
down_revision = "20261221_06"
branch_labels = None
depends_on = None


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE role_code_enum ADD VALUE IF NOT EXISTS 'PARTNER'")
    op.execute("INSERT INTO roles (code, name, is_system) VALUES ('partner', 'Aliado externo', true) "
               "ON CONFLICT (code) DO NOTHING")
    op.create_table(
        "alliance_partners",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.UniqueConstraint("organization_id", "name"),
    )
    op.create_table(
        "alliance_assignments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id"), nullable=False),
        sa.Column("partner_id", sa.Integer(), sa.ForeignKey("alliance_partners.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.UniqueConstraint("organization_id", "project_id", "partner_id", "user_id"),
    )
    op.create_table(
        "alliance_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("assignment_id", sa.Integer(), sa.ForeignKey("alliance_assignments.id"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("shared", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "alliance_settlements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("assignment_id", sa.Integer(), sa.ForeignKey("alliance_assignments.id"), nullable=False),
        sa.Column("concept", sa.String(160), nullable=False),
        sa.Column("amount_minor", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.UniqueConstraint("organization_id", "assignment_id", "concept"),
        sa.CheckConstraint("amount_minor > 0", name="positive_amount"),
        sa.CheckConstraint("currency IN ('PEN', 'USD')", name="supported_currency"),
    )


def downgrade():
    # PostgreSQL conserva la etiqueta del enum. Una cuenta externa impide quitar su rol.
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT 1 FROM users WHERE role_code = 'PARTNER' LIMIT 1")).first():
        raise RuntimeError("Hay cuentas de aliados; resolver su acceso antes de revertir Alianzas")
    op.execute("DELETE FROM roles WHERE code = 'partner'")
    for table in ("alliance_settlements", "alliance_deliveries", "alliance_assignments", "alliance_partners"):
        op.drop_table(table)
