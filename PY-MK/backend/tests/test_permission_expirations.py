"""37-P-09. Las excepciones temporales tienen fecha local y se vuelven a heredar."""
import json
from datetime import date
from importlib import import_module

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from app.common import accesos
from app.db.models.audit_log import AuditLog
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario

CODE = "training.instructor"
TODAY = "2026-12-14"
END = {CODE: TODAY}


@pytest.fixture
def org(db, monkeypatch, seed_data):
    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date.fromisoformat(TODAY))
    return _escenario(db)


@pytest.mark.parametrize("role,grant", [(CO, True), (AD, False)])
def test_inclusive_until_today_then_inherit(http_client, org, monkeypatch, role, grant):
    changed = _niveles(http_client, org, role, capabilities={CODE: grant}, permission_expirations=END)
    assert changed.status_code == 200
    assert changed.json()["permission_expirations"] == END
    team = f"{API}/study/team"
    assert http_client.get(team, headers=org.h[role]).status_code == (200 if grant else 403)
    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 15))
    assert http_client.get(team, headers=org.h[role]).status_code == (403 if grant else 200)
    me = http_client.get(f"{API}/module-access/me", headers=org.h[role]).json()
    assert (CODE in me["capabilities"]) is not grant
    matrix = http_client.get(f"{API}/module-access/matrix", headers=org.h[SA]).json()
    row = next(r for r in matrix["users"] if r["user_id"] == org.u[role])
    assert row["permission_expirations"] == {}
    assert row["capabilities"][CODE]["override"] is None
    # Renovar exige una decisión explícita. Una fecha sola nunca reactiva la regla.
    assert _niveles(http_client, org, role, permission_expirations={CODE: "2026-12-18"}).status_code == 422
    new = _niveles(http_client, org, role, capabilities={CODE: grant}).json()
    assert new["permission_expirations"] == {}
    assert new["capabilities"][CODE]["override"] is grant


def test_audit_and_remove_date_without_changing_grant(http_client, db, org):
    for _ in range(2):
        change = _niveles(http_client, org, CO, capabilities={CODE: True}, permission_expirations=END)
        assert change.status_code == 200
    logs = db.query(AuditLog).filter_by(organization_id=org.org, action="user.access_updated")
    assert json.loads(logs.one().metadata_json)["permission_expirations"]["after"] == END
    url = f"{API}/module-access/{org.u[CO]}/templates/instructor"
    assert http_client.get(url, headers=org.h[SA]).status_code == 422
    permanent = _niveles(http_client, org, CO, permission_expirations={CODE: None}).json()
    assert permanent["permission_expirations"] == {}
    assert permanent["capabilities"][CODE]["override"] is True
    assert logs.count() == 2
    assert http_client.get(url, headers=org.h[SA]).status_code == 200
    assert _niveles(http_client, org, CO, permission_expirations=END).status_code == 200
    inherited = _niveles(http_client, org, CO, capabilities={CODE: None}).json()
    assert inherited["permission_expirations"] == {}
    assert inherited["capabilities"][CODE]["override"] is None


def test_invalid_changes_are_atomic(http_client, db, org):
    other = _escenario(db)
    patch = dict(capabilities={CODE: True}, permission_expirations=END)
    assert _niveles(http_client, org, CO, h=other.h[SA], **patch).status_code == 404
    assert _niveles(http_client, org, CO, h=org.h[AD], **patch).status_code == 403
    assert _niveles(http_client, org, CL, **patch).status_code == 422
    assert _niveles(http_client, org, CO, permission_expirations=END).status_code == 422
    for invalid in ({CODE: "2026-12-13"}, {"no.existe": TODAY}, {CODE: "2026-02-31"}):
        result = _niveles(http_client, org, CO, capabilities={CODE: True}, permission_expirations=invalid)
        assert result.status_code == 422
    assert http_client.get(f"{API}/study/team", headers=org.h[CO]).status_code == 403
    assert not db.query(AuditLog).filter_by(organization_id=org.org, action="user.access_updated").count()


def test_nullable_migration_preserves_existing_adjustments():
    migration = import_module("app.db.migrations.versions.20261221_15_permission_expiration")
    with sa.create_engine("sqlite://").begin() as connection:
        connection.exec_driver_sql("CREATE TABLE user_capabilities (user_id INTEGER PRIMARY KEY, granted BOOLEAN)")
        connection.exec_driver_sql("INSERT INTO user_capabilities VALUES (1, 1)")
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            assert connection.exec_driver_sql("SELECT * FROM user_capabilities").one() == (1, 1, None)
            migration.downgrade()
            assert connection.exec_driver_sql("SELECT * FROM user_capabilities").one() == (1, 1)
