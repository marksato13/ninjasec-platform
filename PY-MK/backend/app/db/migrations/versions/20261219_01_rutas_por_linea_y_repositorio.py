"""Rutas de formación: línea, proveedor, a quién se asignan, repositorio y pedidos de acceso.

Añade columnas con valor por defecto a `study_plans` y `study_modules` (las filas
existentes quedan como rutas de fabricante para colaboradores, sin línea ni repositorio)
y crea `study_repo_access_requests`. No modifica ni borra datos.

Revision ID: 20261219_01
Revises: 20261218_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_01"
down_revision: str | None = "20261218_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("study_plans") as b:
        b.add_column(sa.Column("line", sa.String(12), nullable=True))
        b.add_column(sa.Column("provider", sa.String(12), nullable=False, server_default=sa.text("'fabricante'")))
        b.add_column(sa.Column("audience", sa.String(12), nullable=False, server_default=sa.text("'colaborador'")))
        b.add_column(sa.Column("repository_url", sa.String(500), nullable=True))
        b.create_check_constraint(op.f("ck_study_plans_line"), "line IS NULL OR line IN ('dev', 'sec', 'infra', 'cloud', 'automate', 'auditoria')")
        b.create_check_constraint(op.f("ck_study_plans_provider"), "provider IN ('fabricante', 'ninjatech')")
        b.create_check_constraint(op.f("ck_study_plans_audience"), "audience IN ('colaborador', 'cliente', 'ambos')")
    with op.batch_alter_table("study_modules") as b:
        b.add_column(sa.Column("resource_url", sa.String(500), nullable=True))

    op.create_table(
        "study_repo_access_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("plan_id", sa.Integer(), sa.ForeignKey("study_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("github_user", sa.String(39), nullable=False),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("resolved_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('pendiente', 'concedido', 'rechazado')", name="status"),
    )
    op.create_index("ix_study_repo_access_requests_organization_id", "study_repo_access_requests", ["organization_id"])
    op.create_index("ix_study_repo_access_requests_plan_id", "study_repo_access_requests", ["plan_id"])
    op.create_index("uq_study_repo_access_pending", "study_repo_access_requests", ["plan_id", "user_id"],
                    unique=True, postgresql_where=sa.text("status = 'pendiente'"),
                    sqlite_where=sa.text("status = 'pendiente'"))


def downgrade() -> None:
    op.drop_table("study_repo_access_requests")
    with op.batch_alter_table("study_modules") as b:
        b.drop_column("resource_url")
    with op.batch_alter_table("study_plans") as b:
        b.drop_constraint(op.f("ck_study_plans_audience"), type_="check")
        b.drop_constraint(op.f("ck_study_plans_provider"), type_="check")
        b.drop_constraint(op.f("ck_study_plans_line"), type_="check")
        b.drop_column("repository_url")
        b.drop_column("audience")
        b.drop_column("provider")
        b.drop_column("line")
