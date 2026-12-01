"""`devices` lleva su propia organización.

Antes salía de dos claves que pueden ser nulas: la integración o la sede. Se
rellena desde ellas. No borra ni cambia otro dato, y se detiene sin tocar nada
si un equipo apunta a dos organizaciones distintas o si no se puede saber cuál
es la suya habiendo más de una. Al revertirla se pierde la organización de los equipos sin enlaces.

Revision ID: 20261215_06
Revises: 20261215_05
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261215_06"
down_revision: str | None = "20261215_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    con = op.get_bind()
    # Antes de comprobar: que nadie cambie un enlace entre la comprobación y el relleno.
    if con.dialect.name == "postgresql":
        con.execute(sa.text("LOCK TABLE devices IN ACCESS EXCLUSIVE MODE"))
        con.execute(sa.text("LOCK TABLE integrations, client_sites, clients IN SHARE MODE"))
    cruzados = con.execute(sa.text(
        "SELECT d.id FROM devices d JOIN integrations i ON i.id = d.integration_id "
        "JOIN client_sites s ON s.id = d.site_id JOIN clients c ON c.id = s.client_id "
        "WHERE i.organization_id <> c.organization_id ORDER BY d.id")).scalars().all()
    if cruzados:
        raise RuntimeError(f"Equipos con integración y sede de organizaciones distintas: {cruzados}")

    op.add_column("devices", sa.Column("organization_id", sa.Integer(), nullable=True))
    con.execute(sa.text(
        "UPDATE devices SET organization_id = COALESCE("
        "(SELECT i.organization_id FROM integrations i WHERE i.id = devices.integration_id), "
        "(SELECT c.organization_id FROM client_sites s JOIN clients c ON c.id = s.client_id WHERE s.id = devices.site_id))"))
    sueltos = con.execute(sa.text("SELECT id FROM devices WHERE organization_id IS NULL ORDER BY id")).scalars().all()
    if sueltos:
        orgs = con.execute(sa.text("SELECT id FROM organizations")).scalars().all()
        if len(orgs) != 1:
            raise RuntimeError(f"Equipos sin integración ni sede y más de una organización: {sueltos}")
        con.execute(sa.text("UPDATE devices SET organization_id = :o WHERE organization_id IS NULL"), {"o": orgs[0]})

    op.alter_column("devices", "organization_id", existing_type=sa.Integer(), nullable=False)
    op.create_foreign_key("fk_devices_organization_id_organizations", "devices", "organizations", ["organization_id"], ["id"])
    op.create_index("ix_devices_org", "devices", ["organization_id"])


def downgrade() -> None:
    op.drop_index("ix_devices_org", table_name="devices")
    op.drop_constraint("fk_devices_organization_id_organizations", "devices", type_="foreignkey")
    op.drop_column("devices", "organization_id")
