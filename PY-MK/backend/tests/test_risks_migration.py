"""25-P1: contrato de persistencia de la migración de riesgos.

Estas comprobaciones son independientes del CRUD: protegen las invariantes
que deben existir también para escrituras que no pasen por la API.
"""

from importlib import import_module
from pathlib import Path


def test_migracion_riesgos_define_scores_derivados_y_residual_acotado():
    migration = import_module("app.db.migrations.versions.20260809_07_risks")
    source = migration.__file__
    assert source is not None
    content = Path(source).read_text(encoding="utf-8")

    assert 'sa.Column("device_id", sa.Integer(), nullable=True)' in content
    assert 'sa.ForeignKeyConstraint(["device_id"], ["devices.id"], ondelete="SET NULL")' in content
    assert 'sa.CheckConstraint("inherent_score = likelihood * impact", name="ck_risks_inherent_score")' in content
    assert 'sa.CheckConstraint("residual_score IS NULL OR residual_score <= inherent_score", name="ck_risks_residual_score")' in content


def test_migracion_umbral_conserva_clientes_y_restringe_el_rango():
    import pytest
    import sqlalchemy as sa
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy.exc import IntegrityError

    from app.db.base import Base

    migration = import_module("app.db.migrations.versions.20261222_08_client_risk_threshold")
    engine = sa.create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(sa.text("CREATE TABLE clients (id INTEGER PRIMARY KEY, company_name TEXT NOT NULL)"))
        connection.execute(sa.text("INSERT INTO clients VALUES (1, 'Cliente previo')"))

        def apply(fn):
            ctx = MigrationContext.configure(connection, opts={"target_metadata": Base.metadata})
            with Operations.context(ctx):
                fn()

        apply(migration.upgrade)
        assert connection.execute(sa.text("SELECT company_name, risk_threshold FROM clients")).one() == ("Cliente previo", None)
        for value in (0, 26):
            with pytest.raises(IntegrityError):
                connection.execute(sa.text("UPDATE clients SET risk_threshold=:value"), {"value": value})
        connection.execute(sa.text("UPDATE clients SET risk_threshold=25"))
        assert connection.scalar(sa.text("SELECT risk_threshold FROM clients")) == 25

        apply(migration.downgrade)
        assert [c["name"] for c in sa.inspect(connection).get_columns("clients")] == ["id", "company_name"]
        assert connection.scalar(sa.text("SELECT company_name FROM clients")) == "Cliente previo"
    engine.dispose()
