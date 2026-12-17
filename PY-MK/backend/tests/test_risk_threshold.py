"""25-P1: el límite residual se configura por cliente y no acepta riesgos por sí solo."""

import json

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.enums import RoleCode
from app.db.models.project_member import ProjectMember
from tests.conftest import API
from tests.test_modulos_por_persona import _escenario
from tests.test_risks import _asset_payload, _client, _risk_payload

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def scope(db):
    return _escenario(db)


def _path(client_id):
    return f"{API}/risks/clients/{client_id}/threshold"


def _changes(db, client_id):
    return (
        db.query(AuditLog)
        .filter_by(action="risk_threshold.updated", entity_type="clients", entity_id=str(client_id))
        .order_by(AuditLog.id)
        .all()
    )


def _save(http_client, headers, client_id, threshold):
    response = http_client.put(_path(client_id), headers=headers, json={"threshold": threshold})
    assert response.status_code == 200, response.text
    assert response.json() == {"client_id": client_id, "threshold": threshold}


def _check(http_client, headers, client_id, threshold):
    response = http_client.get(_path(client_id), headers=headers)
    assert response.status_code == 200, response.text
    assert response.json() == {"client_id": client_id, "threshold": threshold}


def test_threshold_persists_per_client_and_audits_only_real_changes(db, http_client, scope):
    admin = scope.h[RoleCode.ADMIN]
    super_admin = scope.h[RoleCode.SUPER_ADMIN]
    other = _client(db, scope.org, "segundo").id

    _check(http_client, admin, scope.c, None)
    _save(http_client, admin, scope.c, 1)
    _check(http_client, super_admin, other, None)
    _save(http_client, admin, other, 9)
    _save(http_client, super_admin, scope.c, 25)
    _save(http_client, super_admin, scope.c, 25)

    db.expire_all()
    assert db.get(Client, scope.c).risk_threshold == 25
    assert db.get(Client, other).risk_threshold == 9
    _check(http_client, admin, scope.c, 25)
    _check(http_client, super_admin, other, 9)
    changes = _changes(db, scope.c)
    assert [(log.user_id, json.loads(log.metadata_json)) for log in changes] == [
        (scope.u[RoleCode.ADMIN], {"previous": None, "threshold": 1}),
        (scope.u[RoleCode.SUPER_ADMIN], {"previous": 1, "threshold": 25}),
    ]


@pytest.mark.parametrize("value", [0, -1, 26, True, False, "7", 7.0, 7.5, None, [], {}])
def test_threshold_rejects_invalid_values_without_changing_data_or_audit(db, http_client, scope, value):
    headers = scope.h[RoleCode.ADMIN]
    _save(http_client, headers, scope.c, 10)
    response = http_client.put(_path(scope.c), headers=headers, json={"threshold": value})
    assert response.status_code == 422, response.text
    _check(http_client, headers, scope.c, 10)
    assert len(_changes(db, scope.c)) == 1


def test_missing_threshold_is_not_a_reset(db, http_client, scope):
    headers = scope.h[RoleCode.ADMIN]
    response = http_client.put(_path(scope.c), headers=headers, json={})
    assert response.status_code == 422, response.text
    _check(http_client, headers, scope.c, None)
    assert not _changes(db, scope.c)


def test_collaborator_can_read_only_assigned_client_and_cannot_write(db, http_client, scope):
    headers = scope.h[RoleCode.COLLABORATOR]
    db.add(ProjectMember(project_id=scope.p, user_id=scope.u[RoleCode.COLLABORATOR]))
    db.commit()
    other = _client(db, scope.org, "sin asignación")
    _save(http_client, scope.h[RoleCode.ADMIN], scope.c, 12)

    _check(http_client, headers, scope.c, 12)
    assert http_client.get(_path(other.id), headers=headers).status_code == 404
    assert http_client.put(_path(scope.c), headers=headers, json={"threshold": 5}).status_code == 403
    _check(http_client, headers, scope.c, 12)
    assert len(_changes(db, scope.c)) == 1


@pytest.mark.parametrize("role", [RoleCode.CLIENT, RoleCode.PARTNER])
def test_portal_profiles_cannot_access_threshold(db, http_client, scope, role):
    headers = scope.h[role]
    url = _path(scope.c)
    assert http_client.get(url, headers=headers).status_code == 403
    assert http_client.put(url, headers=headers, json={"threshold": 6}).status_code == 403
    assert not _changes(db, scope.c)


@pytest.mark.parametrize("role", [RoleCode.ADMIN, RoleCode.SUPER_ADMIN])
def test_foreign_client_is_hidden_for_reads_and_writes(db, http_client, scope, role):
    other = _escenario(db)
    _save(http_client, other.h[RoleCode.ADMIN], other.c, 8)
    url = _path(other.c)
    assert http_client.get(url, headers=scope.h[role]).status_code == 404
    assert http_client.put(url, headers=scope.h[role], json={"threshold": 25}).status_code == 404
    _check(http_client, other.h[RoleCode.ADMIN], other.c, 8)
    assert len(_changes(db, other.c)) == 1


def test_revoking_risk_permissions_applies_to_the_next_request(db, http_client, scope):
    admin = scope.h[RoleCode.ADMIN]
    super_admin = scope.h[RoleCode.SUPER_ADMIN]
    permissions = f"{API}/module-access/{scope.u[RoleCode.ADMIN]}/levels"
    _save(http_client, admin, scope.c, 8)

    for level in ("read", "none"):
        response = http_client.put(permissions, headers=super_admin, json={"modules": {"risks": level}})
        assert response.status_code == 200, response.text
        if level == "read":
            _check(http_client, admin, scope.c, 8)
        else:
            assert http_client.get(_path(scope.c), headers=admin).status_code == 403
        denied = http_client.put(_path(scope.c), headers=admin, json={"threshold": 20})
        assert denied.status_code == 403, denied.text
    _check(http_client, super_admin, scope.c, 8)
    assert len(_changes(db, scope.c)) == 1


def test_setting_threshold_preserves_scores_treatment_status_and_heatmap(http_client, scope):
    headers = scope.h[RoleCode.ADMIN]
    asset = http_client.post(f"{API}/risks/assets", headers=headers, json=_asset_payload(scope.c))
    assert asset.status_code == 201, asset.text
    # Casos por debajo, en el límite, por encima y sin puntuación residual.
    for residual in (5, 6, 7, None):
        payload = _risk_payload(
            scope.c, asset.json()["id"], title=f"Riesgo {residual}",
            residual_score=residual, status="assessed", treatment="mitigate",
        )
        created = http_client.post(f"{API}/risks/", headers=headers, json=payload)
        assert created.status_code == 201, created.text

    def snapshot():
        params = {"client_id": scope.c}
        risks = http_client.get(f"{API}/risks/", headers=headers, params=params)
        heatmap = http_client.get(f"{API}/risks/heatmap", headers=headers, params=params)
        assert risks.status_code == heatmap.status_code == 200
        return risks.json(), heatmap.json()

    before = snapshot()
    assert {item["residual_score"] for item in before[0]} == {5, 6, 7, None}
    assert all(item["inherent_score"] == 20 for item in before[0])
    for threshold in (6, 25, 1):
        _save(http_client, headers, scope.c, threshold)
        assert snapshot() == before
