"""24-P2. Evidencia de inventario para los controles A.5.9, A.5.10 y A.5.12."""

import pytest

from app.db.models.client_site import ClientSite
from app.db.models.compliance import ClientControlStatus, ComplianceControl, ComplianceFramework
from app.db.models.device import Device
from app.db.models.enums import RoleCode
from app.db.models.project_member import ProjectMember
from app.db.seed import seed_compliance_catalog
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_compliance_soa import _client
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario

URL = f"{API}/compliance/evidence/devices"
ZERO = {"public": 0, "internal": 0, "confidential": 0, "restricted": 0}


@pytest.fixture
def case(db, seed_data):
    case = _escenario(db)
    site = ClientSite(client_id=case.c, name="Sede de prueba")
    db.add(site)
    db.commit()
    case.site = site.id
    return case


def _get(http_client, headers, client_id, status=200):
    result = http_client.get(URL, headers=headers, params={"client_id": client_id})
    assert result.status_code == status, result.text
    return result.json()


def test_evidence_returns_only_required_fields_and_distinguishes_owner_from_technician(db, http_client, case):
    integration = _integration(db, case.org)
    integration.client_id = case.c
    integration.config_json = '{"dato":"contenido-reservado-de-prueba"}'
    devices = [
        Device(site_id=case.site, hostname="sede", device_owner=" Área de prueba ", data_classification=" PUBLIC ",
               ip_address="192.0.2.11", serial_number="serie-de-prueba", asset_tag="etiqueta-de-prueba"),
        Device(integration_id=integration.id, hostname="consola", responsible_user_id=case.u[AD],
               data_classification="Internal"),
        Device(site_id=case.site, integration_id=integration.id, hostname="ambos", device_owner="   ",
               data_classification=" confidential "),
        Device(site_id=case.site, hostname="otro", device_owner="Área", data_classification="restricted"),
        Device(site_id=case.site, hostname="sin clasificar", data_classification="valor-desconocido"),
        Device(site_id=case.site, hostname="sin información"),
    ]
    db.add_all(devices)
    db.commit()
    expected = [(True, "public"), (False, "internal"), (False, "confidential"),
                (True, "restricted"), (False, None), (False, None)]
    data = _get(http_client, case.h[AD], case.c)
    assert data == {
        "client_id": case.c, "total": 6, "with_owner": 2, "classified": 4,
        "distribution": {"public": 1, "internal": 1, "confidential": 1, "restricted": 1},
        "items": [
            {"device_id": device.id, "hostname": device.hostname, "has_owner": owner, "data_classification": level}
            for device, (owner, level) in zip(devices, expected, strict=True)
        ],
    }
    assert all(type(item["has_owner"]) is bool for item in data["items"])


def test_evidence_excludes_unrelated_conflicting_and_inactive_devices_before_counting(db, http_client, case):
    other = _client(db, case.org, "B")
    outside = _escenario(db)
    second = ClientSite(client_id=other.id, name="Sede B")
    foreign = ClientSite(client_id=outside.c, name="Sede externa")
    db.add_all([second, foreign])
    own, another = _integration(db, case.org), _integration(db, case.org)
    own.client_id, another.client_id = case.c, other.id
    db.add_all([
        Device(site_id=case.site, hostname="retirado", status="retired", data_classification="internal"),
        Device(integration_id=own.id, hostname="inactivo", status="inactive", device_owner="Área"),
        Device(site_id=second.id, hostname="cliente-b", device_owner="Área"),
        Device(site_id=foreign.id, hostname="externo", data_classification="restricted"),
        Device(site_id=case.site, integration_id=another.id, hostname="contradictorio-a"),
        Device(site_id=second.id, integration_id=own.id, hostname="contradictorio-b"),
        Device(integration_id=_integration(db, case.org).id, hostname="sin cliente"),
    ])
    db.commit()
    assert _get(http_client, case.h[SA], case.c) == {
        "client_id": case.c, "total": 0, "with_owner": 0, "classified": 0, "distribution": ZERO, "items": [],
    }
    assert [item["hostname"] for item in _get(http_client, case.h[SA], other.id)["items"]] == ["cliente-b"]


def test_first_hundred_by_id_do_not_limit_totals_or_distribution(db, http_client, case):
    # El nombre ordena al revés del id. Solo los equipos fuera de la muestra tienen datos.
    rows = [Device(site_id=case.site, hostname=f"equipo-{104 - i:03}") for i in range(104)]
    for row, classification in zip(rows[100:], ZERO, strict=True):
        row.data_classification = classification
        row.device_owner = "Área"
    db.add_all(rows)
    db.commit()
    data = _get(http_client, case.h[AD], case.c)
    assert [item["device_id"] for item in data["items"]] == [row.id for row in rows[:100]]
    assert (data["total"], data["with_owner"], data["classified"]) == (104, 4, 4)
    assert data["distribution"] == {"public": 1, "internal": 1, "confidential": 1, "restricted": 1}


def test_evidence_is_live_and_does_not_write_the_soa(db, http_client, case):
    seed_compliance_catalog(db)
    framework = db.query(ComplianceFramework).filter_by(slug="iso-27001-2022").one()
    control = db.query(ComplianceControl).filter_by(framework_id=framework.id, code="A.5.9").one()
    status = ClientControlStatus(
        client_id=case.c, control_id=control.id, implementation_status="implemented", maturity_level=4,
    )
    device = Device(site_id=case.site, hostname="prueba", device_owner="Equipo", data_classification="public")
    db.add_all([status, device])
    db.commit()
    previous = status.id, status.updated_at
    first = _get(http_client, case.h[AD], case.c)
    assert (first["with_owner"], first["classified"], first["distribution"]["public"]) == (1, 1, 1)

    device.device_owner = None
    device.data_classification = ""
    db.commit()
    second = _get(http_client, case.h[AD], case.c)
    assert (second["with_owner"], second["classified"], second["distribution"]) == (0, 0, ZERO)
    assert second["items"] == [
        {"device_id": device.id, "hostname": "prueba", "has_owner": False, "data_classification": None},
    ]
    db.expire_all()
    [current] = db.query(ClientControlStatus).filter_by(client_id=case.c).all()
    assert (current.id, current.updated_at) == previous
    assert (current.implementation_status, current.maturity_level) == ("implemented", 4)


def test_client_is_required_and_foreign_clients_are_hidden(db, http_client, case):
    foreign = _escenario(db)
    assert http_client.get(URL, headers=case.h[AD]).status_code == 422
    for role in (AD, SA):
        _get(http_client, case.h[role], foreign.c, status=404)


def test_collaborator_needs_an_assignment_for_the_requested_client(db, http_client, case):
    other = _client(db, case.org, "Sin asignar")
    _get(http_client, case.h[CO], case.c, status=404)
    db.add(ProjectMember(project_id=case.p, user_id=case.u[CO]))
    db.add(Device(site_id=case.site, hostname="autorizado"))
    db.commit()
    assert _get(http_client, case.h[CO], case.c)["total"] == 1
    _get(http_client, case.h[CO], other.id, status=404)


@pytest.mark.parametrize("role", [CL, RoleCode.PARTNER])
def test_portal_roles_cannot_read_evidence(http_client, case, role):
    _get(http_client, case.h[role], case.c, status=403)


@pytest.mark.parametrize("module", ["sgsi", "devices"])
def test_both_modules_require_at_least_read_access(http_client, case, module):
    levels = {"sgsi": "read", "devices": "read"}
    assert _niveles(http_client, case, AD, modules=levels).status_code == 200
    _get(http_client, case.h[AD], case.c)
    assert _niveles(http_client, case, AD, modules={module: "none"}).status_code == 200
    _get(http_client, case.h[AD], case.c, status=403)
