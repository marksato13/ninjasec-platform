"""24-P2. Evidencia agregada de accesos al portal para el SGSI."""

from datetime import datetime

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import UserStatus
from app.db.models.user import User
from tests.conftest import API
from tests.test_acceso_de_clientes import _usuario
from tests.test_accesos_niveles import _niveles
from tests.test_compliance_soa import _client
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario


URL = f"{API}/compliance/evidence/portal-access"


@pytest.fixture
def case(db, seed_data):
    return _escenario(db)


def _get(http_client, headers, client_id, status=200):
    response = http_client.get(URL, headers=headers, params={"client_id": client_id})
    assert response.status_code == status, response.text
    return response.json()


def _event(org_id, client_id, action, entity="clients"):
    return AuditLog(
        organization_id=org_id, action=f"client.{action}", entity_type=entity,
        entity_id=str(client_id), metadata_json='{"example":"metadato sintético"}',
    )


def test_only_counts_linked_accounts_and_exact_audit_events(db, http_client, case):
    other = _client(db, case.org, "Cliente distinto")
    remote = _escenario(db)
    enabled = db.get(User, case.u[CL])
    inactive = _usuario(db, case.org, activo=False)
    inactive_status = _usuario(db, case.org)
    archived = _usuario(db, case.org)
    changed_role = _usuario(db, case.org)
    other_account = _usuario(db, case.org)
    db.add_all([
        ClientProfile(client_id=case.c, user_id=user.id, position_title="Cargo sintético")
        for user in (enabled, inactive, inactive_status, archived, changed_role)
    ])
    db.add_all([
        ClientProfile(client_id=other.id, user_id=other_account.id),
        ClientProfile(client_id=case.c, user_id=remote.u[CL]),
        _event(case.org, case.c, "access_granted"),
        _event(case.org, case.c, "access_revoked"),
        _event(case.org, case.c, "access_granted"),
        _event(case.org, other.id, "access_granted"),
        _event(case.org, case.c, "access_revoked", entity="users"),
        _event(case.org, case.c, "updated"),
        _event(remote.org, case.c, "access_revoked"),
    ])
    inactive_status.status = UserStatus.INACTIVE
    archived.archived_at = datetime(2026, 12, 1)
    changed_role.role_code = CO
    changed_role.role_id = db.get(User, case.u[CO]).role_id
    db.commit()

    for role in (AD, SA):
        result = _get(http_client, case.h[role], case.c)
        assert result == {
            "client_id": case.c,
            "linked_profiles": 5,
            "enabled_accounts": 1,
            "disabled_accounts": 4,
            "events": {"granted": 2, "revoked": 1},
        }
        assert all(type(value) is int for key, value in result.items() if key != "events")
        assert all(type(value) is int for value in result["events"].values())
        _get(http_client, case.h[role], remote.c, status=404)


def test_line_limited_admin_sees_counts_but_not_events(db, http_client, case):
    other = _client(db, case.org, "Cliente de otra línea")
    sec = BusinessLine(organization_id=case.org, code="sec-access-qa", name="Sec QA", family="sec")
    dev = BusinessLine(organization_id=case.org, code="dev-access-qa", name="Dev QA", family="dev")
    db.add_all([sec, dev])
    db.flush()
    db.add_all([
        UserLine(user_id=case.u[AD], line_id=sec.id),
        ClientLine(client_id=case.c, line_id=sec.id),
        ClientLine(client_id=other.id, line_id=dev.id),
        ClientProfile(client_id=case.c, user_id=case.u[CL]),
        _event(case.org, case.c, "access_granted"),
    ])
    db.commit()

    assert _get(http_client, case.h[AD], case.c) == {
        "client_id": case.c,
        "linked_profiles": 1,
        "enabled_accounts": 1,
        "disabled_accounts": 0,
        "events": None,
    }
    assert _get(http_client, case.h[SA], case.c)["events"] == {"granted": 1, "revoked": 0}
    _get(http_client, case.h[AD], other.id, status=404)

    assert _niveles(http_client, case, AD, modules={"users": "read"}).status_code == 200
    _get(http_client, case.h[AD], case.c)
    _get(http_client, case.h[AD], other.id, status=404)
    updated = http_client.put(
        f"{API}/module-access/lines/{sec.id}", headers=case.h[SA], json={"policies": {"users": "none"}},
    )
    assert updated.status_code == 200, updated.text
    _get(http_client, case.h[AD], case.c, status=403)


def test_grant_and_revoke_update_evidence_without_leaving_the_account_linked(http_client, case):
    headers = case.h[AD]
    access_url = f"{API}/clients/{case.c}/access"
    empty = {
        "client_id": case.c,
        "linked_profiles": 0,
        "enabled_accounts": 0,
        "disabled_accounts": 0,
        "events": {"granted": 0, "revoked": 0},
    }
    assert _get(http_client, headers, case.c) == empty
    granted = http_client.post(access_url, headers=headers, json={"user_id": case.u[CL]})
    assert granted.status_code == 201, granted.text
    assert _get(http_client, headers, case.c) == {
        **empty, "linked_profiles": 1, "enabled_accounts": 1, "events": {"granted": 1, "revoked": 0},
    }
    revoked = http_client.delete(f"{access_url}/{case.u[CL]}", headers=headers)
    assert revoked.status_code == 200, revoked.text
    assert _get(http_client, headers, case.c) == {**empty, "events": {"granted": 1, "revoked": 1}}


@pytest.mark.parametrize("module", ["sgsi", "clients", "users"])
def test_required_modules_can_be_read_only_and_cannot_be_absent(http_client, case, module):
    assert _niveles(http_client, case, AD, modules={
        "sgsi": "read", "clients": "read", "users": "read",
    }).status_code == 200
    _get(http_client, case.h[AD], case.c)
    assert _niveles(http_client, case, AD, modules={module: "none"}).status_code == 200
    _get(http_client, case.h[AD], case.c, status=403)


def test_evidence_requires_a_client_id_and_an_admin_role(http_client, case):
    assert http_client.get(URL, headers=case.h[AD]).status_code == 422
    for role in (CL, CO):
        _get(http_client, case.h[role], case.c, status=403)
