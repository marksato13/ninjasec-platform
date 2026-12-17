"""29-P3: carga inicial, restricción de borrado y reversión del vínculo."""

from importlib import import_module

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from app.db.base import Base


def test_backfill_vincula_solo_identidades_completas_y_unicas():
    migration = import_module("app.db.migrations.versions.20261222_09_device_catalog_link")
    engine = sa.create_engine("sqlite://")
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys=ON")
            conn.exec_driver_sql("CREATE TABLE catalog_devices (id INTEGER PRIMARY KEY, brand TEXT, model TEXT)")
            conn.exec_driver_sql("CREATE TABLE devices (id INTEGER PRIMARY KEY, vendor TEXT, model TEXT)")
            conn.exec_driver_sql(
                "INSERT INTO catalog_devices VALUES (10, ' Red ', 'Uno'), (20, 'Red', 'Dos'), "
                "(21, 'red', 'dos '), (30, ' ', 'Uno')"
            )
            conn.exec_driver_sql(
                "INSERT INTO devices VALUES (1, ' RED ', ' UNO '), (2, 'red', 'dos'), "
                "(3, 'red', NULL), (4, '', 'uno'), (5, 'red', 'oculto')"
            )
            context = MigrationContext.configure(conn, opts={"target_metadata": Base.metadata})
            with Operations.context(context):
                migration.upgrade()
                rows = conn.exec_driver_sql("SELECT id, catalog_device_id FROM devices ORDER BY id").all()
                assert rows == [(1, 10), (2, None), (3, None), (4, None), (5, None)]
                with pytest.raises(sa.exc.IntegrityError):
                    conn.exec_driver_sql("DELETE FROM catalog_devices WHERE id = 10")
                migration.downgrade()
            assert conn.exec_driver_sql("SELECT count(*) FROM devices").scalar_one() == 5
            assert {col["name"] for col in sa.inspect(conn).get_columns("devices")} == {"id", "vendor", "model"}
    finally:
        engine.dispose()
