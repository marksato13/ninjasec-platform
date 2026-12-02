"""`job_applications` lleva su propia organización.

Se rellena con la de su línea y la de cada persona que la tocó: quien la revisa, comenta, evalúa o
sube un adjunto, y la cuenta que salió de ella.
No borra ni cambia otro dato, y se detiene sin tocar nada si una postulación señala a dos
organizaciones, o si no señala a ninguna habiendo más de una. Al revertirla se pierde la
organización de las que no señalan a ninguna.

Revision ID: 20261216_01
Revises: 20261215_06
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "20261216_01"
down_revision: str | None = "20261215_06"
branch_labels = None
depends_on = None

SENALES = (
    "SELECT a.id, l.organization_id FROM job_applications a JOIN business_lines l ON l.id = a.line_id",
    "SELECT s.application_id, u.organization_id FROM application_assignments s JOIN users u ON u.id = s.reviewer_user_id",
    "SELECT p.source_application_id, u.organization_id FROM collaborator_profiles p JOIN users u ON u.id = p.user_id "
    "WHERE p.source_application_id IS NOT NULL",
    "SELECT n.application_id, u.organization_id FROM application_notes n JOIN users u ON u.id = n.author_user_id",
    "SELECT r.application_id, u.organization_id FROM application_reviews r JOIN users u ON u.id = r.reviewer_user_id",
    "SELECT f.application_id, u.organization_id FROM application_attachments f JOIN users u ON u.id = f.uploaded_by_user_id",
)


def upgrade() -> None:
    con = op.get_bind()
    # Antes de comprobar: que nadie cambie una señal entre la comprobación y el relleno.
    if con.dialect.name == "postgresql":
        con.execute(sa.text("LOCK TABLE job_applications IN ACCESS EXCLUSIVE MODE"))
        con.execute(sa.text("LOCK TABLE business_lines, application_assignments, collaborator_profiles, application_notes, "
                         "application_reviews, application_attachments, users IN SHARE MODE"))
    orgs: dict[int, set[int]] = {i: set() for i in con.execute(sa.text("SELECT id FROM job_applications")).scalars()}
    for consulta in SENALES:
        for ident, org in con.execute(sa.text(consulta)):
            if org is not None and ident in orgs:
                orgs[ident].add(org)
    cruzadas = sorted(i for i, s in orgs.items() if len(s) > 1)
    if cruzadas:
        raise RuntimeError(f"Postulaciones entre organizaciones distintas: {cruzadas}")
    sueltas = sorted(i for i, s in orgs.items() if not s)
    if sueltas:
        todas = con.execute(sa.text("SELECT id FROM organizations")).scalars().all()
        if len(todas) != 1:
            raise RuntimeError(f"Postulaciones sin organización deducible y más de una organización: {sueltas}")
        for i in sueltas:
            orgs[i] = {todas[0]}

    op.add_column("job_applications", sa.Column("organization_id", sa.Integer(), nullable=True))
    for i, s in orgs.items():
        con.execute(sa.text("UPDATE job_applications SET organization_id = :o WHERE id = :i"), {"o": next(iter(s)), "i": i})
    op.alter_column("job_applications", "organization_id", existing_type=sa.Integer(), nullable=False)
    op.create_foreign_key("fk_job_applications_organization_id_organizations", "job_applications", "organizations",
                          ["organization_id"], ["id"])
    op.create_index("ix_job_applications_org", "job_applications", ["organization_id"])


def downgrade() -> None:
    op.drop_index("ix_job_applications_org", table_name="job_applications")
    op.drop_constraint("fk_job_applications_organization_id_organizations", "job_applications", type_="foreignkey")
    op.drop_column("job_applications", "organization_id")
