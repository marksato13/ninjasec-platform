"""Contrato HTTP del reparto de utilidades entre aliados de un proyecto."""

from copy import deepcopy

import pytest

from app.core.security import create_access_token
from app.db.models.enums import RoleCode
from tests.test_seguimiento import API, _auth, _usuario, mundo, org  # noqa: F401


def post(client, path, headers, payload=None):
    response = client.post(path, headers=headers, json=payload)
    assert response.status_code in (200, 201), response.text
    return response.json()


def history(client, path, headers):
    response = client.get(path, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def project_profit(db, http_client, mundo, org):
    base = f"{API}/alliances"
    project = f"{base}/projects/{mundo['p_infra']}"
    partners = []
    for name in ("Norte", "Sur"):
        user = _usuario(db, org, RoleCode.PARTNER, f"profit-{name.lower()}@example.test")
        company = post(http_client, base + "/partners", mundo["h"], {"name": f"Reparto {name}"})
        post(http_client, project + "/assignments", mundo["h"], {
            "partner_id": company["id"], "user_id": user.id,
        })
        partners.append((company["id"], _auth(create_access_token(user.email))))
    return project + "/profit", partners


def terms(first, second):
    return {
        "period": "2026-11", "currency": "PEN", "rule": "percent", "income_minor": 1106,
        "shares": [
            {"partner_id": first, "contribution_minor": 200, "basis_points": 2500},
            {"partner_id": second, "contribution_minor": 100, "basis_points": 7500},
        ],
        "costs": [
            {"reference": "Material externo", "partner_id": second, "amount_minor": 80},
            {"reference": "Movilidad", "partner_id": first, "amount_minor": 25},
        ],
    }


@pytest.mark.parametrize(("rule", "currency", "payouts"), [
    ("percent", "PEN", [250, 751]),
    ("contributions", "USD", [667, 334]),
])
def test_profit_preview_confirmation_and_partner_history(
    http_client, mundo, project_profit, rule, currency, payouts,
):
    path, partners = project_profit
    admin = mundo["h"]
    first, second = (pid for pid, _ in partners)
    payload = terms(first, second)
    payload.update(rule=rule, currency=currency)
    if rule == "contributions":
        for share in payload["shares"]:
            share["basis_points"] = 0
    post(http_client, path + "/agreements", admin, payload)
    draft, = history(http_client, path, admin)
    assert draft["status"] == "draft"
    assert draft["net_minor"] == 1001
    assert draft["agreement"] == {
        **payload, "costs": sorted(payload["costs"], key=lambda cost: cost["reference"]),
    }
    expected = [
        {"partner_id": first, "contribution_minor": 200, "cost_minor": 25, "payout_minor": payouts[0]},
        {"partner_id": second, "contribution_minor": 100, "cost_minor": 80, "payout_minor": payouts[1]},
    ]
    assert sorted(draft["allocations"], key=lambda row: row["partner_id"]) == expected
    confirm = f"{path}/{draft['id']}/confirm"
    for _, partner in partners:
        assert history(http_client, path, partner) == []
        assert http_client.post(confirm, headers=partner).status_code == 403
        assert http_client.post(path + "/agreements", headers=partner, json=payload).status_code == 403
    post(http_client, confirm, admin)
    confirmed, = history(http_client, path, admin)
    assert confirmed["id"] == draft["id"]
    assert confirmed["status"] == "confirmed"
    assert confirmed["allocations"] == draft["allocations"]
    for (_, partner), allocation in zip(partners, expected):
        record, = history(http_client, path, partner)
        assert record["allocations"] == [allocation]
        assert not ({"agreement", "shares", "costs", "income_minor", "net_minor"} & record.keys())
        other_project = f"{API}/alliances/projects/{mundo['p_b']}/profit"
        assert http_client.get(other_project, headers=partner).status_code == 404


def test_invalid_agreements_leave_history_empty(http_client, mundo, project_profit):
    path, partners = project_profit
    valid = terms(*(pid for pid, _ in partners))
    duplicates = deepcopy(valid["shares"])
    duplicates[1]["partner_id"] = duplicates[0]["partner_id"]
    for changes in (
        {"period": "2026-13"}, {"currency": "EUR"}, {"rule": "fixed"},
        {"income_minor": 10.5}, {"income_minor": -1}, {"shares": duplicates},
        {"shares": valid["shares"][:1]}, {"costs": valid["costs"] * 2},
        {"rule": "contributions", "shares": [
            {**s, "basis_points": 0, "contribution_minor": 0} for s in valid["shares"]
        ]},
    ):
        response = http_client.post(path + "/agreements", headers=mundo["h"], json=valid | changes)
        assert response.status_code == 422, (changes, response.text)
    assert history(http_client, path, mundo["h"]) == []


def test_profit_versions_and_double_counted_cost(http_client, mundo, project_profit):
    path, partners = project_profit
    admin = mundo["h"]
    payload = terms(*(pid for pid, _ in partners))
    agreements = path + "/agreements"
    first = post(http_client, agreements, admin, payload)
    assert post(http_client, agreements, admin, payload)["id"] == first["id"]

    amended = payload | {"income_minor": 50}
    latest = post(http_client, agreements, admin, amended)
    assert latest["version"] == first["version"] + 1
    assert latest["net_minor"] == -55
    assert [row["payout_minor"] for row in latest["allocations"]] == [0, 0]
    assert http_client.post(f"{path}/{first['id']}/confirm", headers=admin).status_code == 409
    wrong_project = f"{API}/alliances/projects/{mundo['p_b']}/profit"
    assert http_client.post(f"{wrong_project}/{latest['id']}/confirm", headers=admin).status_code == 404

    confirm = f"{path}/{latest['id']}/confirm"
    confirmed = post(http_client, confirm, admin)
    assert post(http_client, confirm, admin) == confirmed
    assert http_client.post(agreements, headers=admin, json=payload).status_code == 409
    repeated_cost = post(http_client, agreements, admin, payload | {"period": "2026-12"})
    response = http_client.post(f"{path}/{repeated_cost['id']}/confirm", headers=admin)
    assert response.status_code == 409, response.text
    assert [row for row in history(http_client, path, admin) if row["status"] == "confirmed"] == [confirmed]
    for _, partner in partners:
        own, = history(http_client, path, partner)
        assert own["id"] == latest["id"]


@pytest.mark.parametrize("permission", ["projects.alliance_finances", "projects.view_budget"])
def test_finance_revocation_preserves_deliveries_and_own_payment(
    db, http_client, mundo, org, project_profit, permission,
):
    path, partners = project_profit
    base = path.removesuffix("/profit")
    admin = mundo["h"]
    supervisor = _usuario(db, org, RoleCode.SUPER_ADMIN, "super-ally@example.test")
    root = _auth(create_access_token(supervisor.email))
    change = f"{API}/module-access/{mundo['admin'].id}/levels"
    payload = terms(*(pid for pid, _ in partners))
    draft = post(http_client, path + "/agreements", admin, payload)
    confirm = f"{path}/{draft['id']}/confirm"
    assignment = history(http_client, base, admin)["assignments"][0]["id"]
    payment = {"assignment_id": assignment, "concept": "Hito 1", "currency": "PEN", "amount_minor": 250}
    post(http_client, base + "/settlements", admin, payment)
    post(http_client, base + "/deliveries", admin, {
        "assignment_id": assignment, "title": "Informe", "shared": True,
    })
    assert http_client.put(change, json={"capabilities": {permission: False}}, headers=root).status_code == 200
    view = history(http_client, base, admin)
    assert view["can_manage"] and not view["can_view_finances"]
    assert not view["settlements"] and view["deliveries"][0]["title"] == "Informe"
    assert http_client.get(path, headers=admin).status_code == 403
    for url, data in [(base + "/settlements", payment), (path + "/agreements", payload), (confirm, None)]:
        assert http_client.post(url, headers=admin, json=data).status_code == 403
    own = history(http_client, base, partners[0][1])
    assert own["can_view_finances"] and own["settlements"][0]["amount_minor"] == 250
    assert not history(http_client, base, partners[1][1])["settlements"]
    assert history(http_client, base, root)["can_view_finances"]
    assert http_client.put(change, json={"capabilities": {permission: None}}, headers=root).status_code == 200
    restored = history(http_client, base, admin)
    assert restored["can_view_finances"] and len(restored["settlements"]) == 1
    assert history(http_client, path, admin) == [draft]
