"""Líneas de negocio y a quién se asignan.

Dos tablas nuevas. Carga el catálogo inicial en cada organización y da a cada
admin las líneas encendidas, para que nadie pierda acceso cuando se apliquen.
No toca tablas existentes. Bajar borra solo estas dos.

Revision ID: 20261206_01
Revises: 20261205_01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261206_01"
down_revision: str | None = "20261205_01"
branch_labels = None
depends_on = None

# Copia fija: una migración no depende de código que puede cambiar después.
_CATALOGO = (
    ("sec", "Ninja Sec", "Ciberseguridad y vulnerabilidades.", "sec", True),
    ("audit", "Ninja Auditoría", "Auditorías, cumplimiento y brechas.", "sec", True),
    ("infra", "Ninja Infra", "Redes, firewalls, servidores y documentación.", "sec", True),
    ("cloud", "Ninja Cloud", "Diseño y seguridad en la nube.", "sec", True),
    ("dev", "Ninja Dev", "Sistemas a medida y APIs.", "dev", True),
    ("auto", "Ninja Automate", "Automatización e integraciones.", "dev", True),
    ("soc", "Ninja SOC", "Monitoreo de seguridad y respuesta a incidentes.", "sec", False),
    ("pentest", "Ninja Pentest", "Pruebas de intrusión autorizadas.", "sec", False),
    ("backup", "Ninja Backup", "Respaldo y recuperación ante desastres.", "sec", False),
    ("devops", "Ninja DevOps", "Integración, despliegue y observabilidad.", "dev", False),
    ("data", "Ninja Data", "Datos, analítica y tableros.", "dev", False),
    ("ai", "Ninja IA", "Aplicaciones con inteligencia artificial.", "dev", False),
    ("qa", "Ninja QA", "Pruebas y calidad de software.", "dev", False),
    ("design", "Ninja Design", "Diseño de interfaces y experiencia.", "dev", False),
    ("support", "Ninja Support", "Mesa de ayuda y soporte.", None, False),
    ("consulting", "Ninja Consulting", "Consultoría y gestión de TI.", None, False),
    ("academy", "Ninja Academy", "Capacitación.", None, False),
)


def upgrade() -> None:
    op.create_table(
        "business_lines",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("family", sa.String(10), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_business_lines_org_code"),
        sa.CheckConstraint("family IS NULL OR family IN ('sec', 'dev')", name="ck_business_lines_family"),
    )
    op.create_table(
        "user_lines",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("line_id", sa.Integer(), sa.ForeignKey("business_lines.id"), primary_key=True),
    )
    op.create_index("ix_user_lines_line", "user_lines", ["line_id"])

    con = op.get_bind()
    alta = sa.text(
        "INSERT INTO business_lines (organization_id, code, name, description, family, is_active, created_at) "
        "SELECT id, :code, :name, :description, :family, :activa, now() FROM organizations"
    ).bindparams(sa.bindparam("family", type_=sa.String()), sa.bindparam("activa", type_=sa.Boolean()))
    for code, name, description, family, activa in _CATALOGO:
        con.execute(alta, {"code": code, "name": name, "description": description, "family": family, "activa": activa})
    con.execute(sa.text(
        "INSERT INTO user_lines (user_id, line_id) "
        "SELECT u.id, l.id FROM users u JOIN business_lines l ON l.organization_id = u.organization_id "
        "WHERE lower(u.role_code::text) = 'admin' AND l.is_active"
    ))


def downgrade() -> None:
    op.drop_index("ix_user_lines_line", table_name="user_lines")
    op.drop_table("user_lines")
    op.drop_table("business_lines")
