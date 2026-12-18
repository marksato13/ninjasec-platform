"""Evidencia agregada de gestión de configuraciones para el control A.8.9."""

import json
from datetime import datetime, timedelta

import pytest

from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.device_config import DeviceConfig
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_compliance_device_evidence import case  # noqa: F401
from tests.test_compliance_soa import _client
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CL, SA, _escenario


URL = f"{API}/compliance/evidence/configurations"
WHEN = datetime(2026, 12, 1)


def _get(http_client, headers, client_id, status=200):
    response = http_client.get(URL, headers=headers, params={"client_id": client_id})
    assert response.status_code == status, response.text
    return response.json()


def _parsed(*, reversed_order=False, **overrides):
    data = {
        "vendor": "cisco_ios",
        "interfaces": [
            {"name": "Gi0/1", "adminStatus": "up"},
            {"name": "Gi0/2", "adminStatus": "down"},
        ],
        "vlans": [{"id": 10, "name": "Prueba A"}, {"id": 20, "name": "Prueba B"}],
        "staticRoutes": [
            {"destination": "192.0.2.0", "mask": "255.255.255.0", "nextHop": "192.0.2.1"},
            {"destination": "198.51.100.0", "mask": "255.255.255.0", "nextHop": "198.51.100.1"},
        ],
        "warnings": [],
    }
    if reversed_order:
        for section in ("interfaces", "vlans", "staticRoutes"):
            data[section].reverse()
    return {**data, **overrides}


def _snapshot(db, device, user_id, payload, *, day=0, vendor="cisco_ios"):
    db.add(DeviceConfig(
        device_id=device.id,
        vendor_detected=vendor,
        raw_config="Texto original sintético",
        parsed_json=payload if isinstance(payload, str) else json.dumps(payload),
        parse_warnings='["Aviso de almacenamiento sintético"]',
        uploaded_by=user_id,
        uploaded_at=WHEN + timedelta(days=day),
    ))
    db.flush()


def test_only_numeric_aggregates_and_the_two_latest_snapshots(db, http_client, case):
    devices = [
        Device(site_id=case.site, hostname=f"equipo-ficticio-{index}", status="active")
        for index in range(5)
    ]
    unchanged, changed, invalid_latest, invalid_previous, _ = devices
    db.add_all(devices)
    db.flush()

    user_id = case.u[AD]
    # El ID desempata; la fecha manda aunque se inserte al final una captura histórica.
    _snapshot(db, unchanged, user_id, _parsed(interfaces=[{"name": "Gi0/1", "adminStatus": "down"}]))
    _snapshot(db, unchanged, user_id, _parsed(reversed_order=True, warnings=["Otro aviso"]))
    _snapshot(db, unchanged, user_id, _parsed())
    _snapshot(db, unchanged, user_id, _parsed(interfaces=[{"name": "Gi0/3", "adminStatus": "up"}]), day=-1)
    _snapshot(db, changed, user_id, _parsed())
    _snapshot(db, changed, user_id, _parsed(vlans=[{"id": 10, "name": "Red nueva"}]), day=1)
    _snapshot(db, invalid_latest, user_id, _parsed(), day=1)
    _snapshot(db, invalid_latest, user_id, "{incompleto", day=2)
    _snapshot(db, invalid_previous, user_id, _parsed())
    _snapshot(db, invalid_previous, user_id, _parsed(interfaces=[{"name": "Gi0/1"}]), day=1)
    _snapshot(db, invalid_previous, user_id, _parsed(), day=2)
    db.commit()

    result = _get(http_client, case.h[AD], case.c)
    assert result == {
        "client_id": case.c,
        "total_devices": 5,
        "with_configuration": 4,
        "with_valid_latest": 3,
        "comparable": 2,
        "changed": 1,
        "invalid_latest": 1,
    }
    assert all(type(value) is int for value in result.values())


@pytest.mark.parametrize(
    ("payload", "vendor"),
    [
        (_parsed(vendor="mikrotik"), "cisco_ios"),
        (_parsed(), "mikrotik"),
        (_parsed(interfaces=[], vlans=[], staticRoutes=[]), "cisco_ios"),
        ({"vendor": "cisco_ios", "interfaces": [{"name": "Gi0/1", "adminStatus": "up"}]}, "cisco_ios"),
    ],
    ids=["vendor-en-json", "vendor-en-captura", "sin-inventario", "secciones-ausentes"],
)
def test_invalid_latest_snapshot_does_not_fall_back(db, http_client, case, payload, vendor):
    device = Device(site_id=case.site, hostname="captura-invalida", status="active")
    db.add(device)
    db.flush()
    _snapshot(db, device, case.u[AD], _parsed())
    _snapshot(db, device, case.u[AD], payload, day=1, vendor=vendor)
    db.commit()
    result = _get(http_client, case.h[AD], case.c)
    assert result == {
        "client_id": case.c,
        "total_devices": 1,
        "with_configuration": 1,
        "with_valid_latest": 0,
        "comparable": 0,
        "changed": 0,
        "invalid_latest": 1,
    }


def test_inactive_conflicting_and_foreign_devices_do_not_affect_the_aggregate(db, http_client, case):
    other = _client(db, case.org, "Cliente B")
    foreign = _escenario(db)
    foreign_site = ClientSite(client_id=foreign.c, name="Sede externa")
    db.add(foreign_site)
    db.flush()
    own = _integration(db, case.org)
    another = _integration(db, case.org)
    own.client_id = case.c
    another.client_id = other.id
    valid = Device(integration_id=own.id, hostname="equipo-atribuible", status="active")
    devices = [
        valid,
        Device(site_id=case.site, hostname="retirado", status="retired"),
        Device(site_id=case.site, integration_id=another.id, hostname="conflictivo", status="active"),
        Device(site_id=foreign_site.id, hostname="equipo-externo", status="active"),
    ]
    db.add_all(devices)
    db.flush()
    for device in devices:
        _snapshot(db, device, case.u[AD], _parsed())
    db.commit()

    assert _get(http_client, case.h[SA], case.c) == {
        "client_id": case.c,
        "total_devices": 1,
        "with_configuration": 1,
        "with_valid_latest": 1,
        "comparable": 0,
        "changed": 0,
        "invalid_latest": 0,
    }
    _get(http_client, case.h[SA], foreign.c, status=404)
    _get(http_client, case.h[AD], foreign.c, status=404)


def test_access_respects_client_line_and_internal_role(db, http_client, case):
    other = _client(db, case.org, "Otra línea")
    sec = BusinessLine(organization_id=case.org, code="sec-qa", name="Sec QA", family="sec")
    dev = BusinessLine(organization_id=case.org, code="dev-qa", name="Dev QA", family="dev")
    db.add_all([sec, dev])
    db.flush()
    db.add_all([
        UserLine(user_id=case.u[AD], line_id=sec.id),
        ClientLine(client_id=case.c, line_id=sec.id),
        ClientLine(client_id=other.id, line_id=dev.id),
        Device(site_id=case.site, hostname="equipo-de-su-linea", status="active"),
    ])
    db.commit()

    assert _get(http_client, case.h[AD], case.c)["total_devices"] == 1
    _get(http_client, case.h[AD], other.id, status=404)
    _get(http_client, case.h[CL], case.c, status=403)
    assert http_client.get(URL, headers=case.h[AD]).status_code == 422


@pytest.mark.parametrize("module", ["sgsi", "devices"])
def test_both_modules_require_read_permission(http_client, case, module):
    levels = {"sgsi": "read", "devices": "read"}
    assert _niveles(http_client, case, AD, modules=levels).status_code == 200
    assert _get(http_client, case.h[AD], case.c)["total_devices"] == 0
    assert _niveles(http_client, case, AD, modules={module: "none"}).status_code == 200
    _get(http_client, case.h[AD], case.c, status=403)
