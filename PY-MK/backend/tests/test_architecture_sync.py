"""27-P2. Sincronización de inventario en borradores de arquitectura."""

import json

import pytest

from app.db.models.architecture import ArchitectureElement, ArchitectureModel, ArchitectureRelationship
from app.db.models.audit_log import AuditLog
from app.db.models.client_service import ClientService
from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.device_connection import DeviceConnection
from app.db.models.project_member import ProjectMember
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_architecture_persistence import _client, _model
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def case(db):
    case = _escenario(db)
    case.model = _model(db, case.c, case.org).id
    site = ClientSite(client_id=case.c, name="Sede de prueba")
    db.add(site)
    db.commit()
    case.site = site.id
    return case


def _device(db, name, kind="server", *, site=None, integration=None):
    item = Device(hostname=name, device_type=kind, site_id=site, integration_id=integration)
    db.add(item)
    db.flush()
    return item.id


def _link(db, source, target, kind):
    item = DeviceConnection(source_device_id=source, target_device_id=target, link_type=kind)
    db.add(item)
    db.flush()
    return item.id


def _sync(http_client, model_id, headers, *, created=0, updated=0, unchanged=0, status=200):
    result = http_client.post(f"{API}/architecture/models/{model_id}/sync-technology", headers=headers)
    assert result.status_code == status, result.text
    if status == 200:
        assert result.json() == {"created": created, "updated": updated, "unchanged": unchanged}


def _snapshot(db, model_id):
    db.expire_all()
    model = db.get(ArchitectureModel, model_id)
    elements = {(e.source_module, e.source_id): e for e in model.elements}
    links = {link.source_connection_id: link for link in model.relationships}
    assert len(elements) == len(model.elements)
    assert len(links) == len(model.relationships)
    return elements, links


def test_sync_maps_each_inventory_source_once_and_retries_without_new_ids(db, http_client, case):
    integration = _integration(db, case.org)
    integration.client_id = case.c
    server = _device(db, "srv", integration=integration.id)
    router = _device(db, "rt", "router", site=case.site)
    switch = _device(db, "sw", "switch", site=case.site, integration=integration.id)
    firewall = _device(db, "fw", "firewall", site=case.site)
    cable = _link(db, server, switch, "ethernet")
    vpn = _link(db, router, firewall, "VPN")
    db.add_all([ClientService(client_id=case.c, service_id=case.s) for _ in range(2)])
    db.commit()

    expected = {
        ("client_sites", str(case.site)): "Location",
        ("integrations", str(integration.id)): "SystemSoftware",
        ("services", str(case.s)): "TechnologyService",
        ("devices", str(server)): "Node",
    }
    for device_id in (router, switch, firewall):
        expected["devices", str(device_id)] = "Device"
        expected["device_networks", str(device_id)] = "CommunicationNetwork"

    _sync(http_client, case.model, case.h[AD], created=12)
    elements, links = _snapshot(db, case.model)
    assert {key: e.element_type for key, e in elements.items()} == expected
    assert all(e.layer == "technology" and e.properties_json["inventory_sync"] is True for e in elements.values())
    ids = {key: e.id for key, e in elements.items()}
    assert {key: (r.source_element_id, r.target_element_id, r.relationship_type) for key, r in links.items()} == {
        cable: (ids["devices", str(server)], ids["devices", str(switch)], "association"),
        vpn: (ids["devices", str(router)], ids["devices", str(firewall)], "flow"),
    }
    link_ids = {key: r.id for key, r in links.items()}

    _sync(http_client, case.model, case.h[SA], unchanged=12)
    elements, links = _snapshot(db, case.model)
    assert {key: e.id for key, e in elements.items()} == ids
    assert {key: r.id for key, r in links.items()} == link_ids
    [audit] = db.query(AuditLog).filter_by(
        entity_type="ArchitectureModel", entity_id=str(case.model), action="architecture_model.technology_synced",
    ).all()
    assert audit.user_id == case.u[AD]
    assert json.loads(audit.metadata_json) == {"created": 12, "updated": 0, "unchanged": 0}


def test_rename_and_link_change_update_the_same_rows_and_preserve_manual_data(db, http_client, case):
    server = _device(db, "servidor", site=case.site)
    peer = _device(db, "segundo", site=case.site)
    cable = _link(db, server, peer, "ethernet")
    target = _model(db, case.c, case.org, state="target").id
    manual = ArchitectureElement(
        model_id=case.model, layer="technology", element_type="Node",
        name="servidor", properties_json={"nota": "Referencia manual"},
    )
    db.add(manual)
    db.commit()
    _sync(http_client, case.model, case.h[AD], created=4)
    elements, links = _snapshot(db, case.model)
    node = elements["devices", str(server)].id
    link_id = links[cable].id
    db.add(ArchitectureRelationship(
        model_id=case.model, source_element_id=node, target_element_id=elements["devices", str(peer)].id,
        relationship_type="association", label="Referencia manual",
    ))
    db.get(Device, server).hostname = "servidor-renombrado"
    db.get(DeviceConnection, cable).link_type = "tunnel"
    db.commit()

    _sync(http_client, case.model, case.h[AD], updated=2, unchanged=2)
    elements, links = _snapshot(db, case.model)
    renamed = elements["devices", str(server)]
    assert (renamed.id, renamed.name) == (node, "servidor-renombrado")
    assert (links[cable].id, links[cable].relationship_type) == (link_id, "flow")
    assert links[None].label == "Referencia manual"
    assert links[None].relationship_type == "association"
    assert elements[None, None].id == manual.id
    assert manual.name == "servidor"
    assert manual.properties_json == {"nota": "Referencia manual"}
    assert _snapshot(db, target) == ({}, {})

    _sync(http_client, target, case.h[AD], created=4)
    other_elements, other_links = _snapshot(db, target)
    assert other_elements["devices", str(server)].id != node
    assert other_links[cable].id != link_id


def test_only_the_models_client_contributes_devices_links_and_services(db, http_client, case):
    other = _client(db, case.org, "B")
    site = ClientSite(client_id=other.id, name="Sede B")
    db.add(site)
    first, second = _integration(db, case.org), _integration(db, case.org)
    first.client_id, second.client_id = case.c, other.id
    db.add(ClientService(client_id=other.id, service_id=case.s))
    own = _device(db, "propio", site=case.site)
    external = _device(db, "otro", site=site.id)
    _device(db, "cruzado A", site=case.site, integration=second.id)
    _device(db, "cruzado B", site=site.id, integration=first.id)
    _device(db, "sin cliente", integration=_integration(db, case.org).id)
    _link(db, own, external, "ethernet")
    _link(db, external, own, "vpn")
    foreign = _escenario(db)
    db.add(ClientService(client_id=case.c, service_id=foreign.s))
    db.commit()

    _sync(http_client, case.model, case.h[AD], created=3)
    elements, links = _snapshot(db, case.model)
    assert set(elements) == {
        ("client_sites", str(case.site)), ("integrations", str(first.id)), ("devices", str(own)),
    }
    assert not links


def test_foreign_model_is_hidden_even_to_super_admin(db, http_client, case):
    foreign = _escenario(db)
    for role in (AD, SA):
        _sync(http_client, case.model, foreign.h[role], status=404)
    assert _snapshot(db, case.model) == ({}, {})


@pytest.mark.parametrize("status", ["approved", "superseded"])
def test_only_drafts_can_be_synced(db, http_client, case, status):
    db.get(ArchitectureModel, case.model).status = status
    db.commit()
    _sync(http_client, case.model, case.h[SA], status=409)
    assert _snapshot(db, case.model) == ({}, {})


def test_assigned_collaborator_and_client_cannot_sync(db, http_client, case):
    db.add(ProjectMember(project_id=case.p, user_id=case.u[CO]))
    db.commit()
    for role in (CO, CL):
        _sync(http_client, case.model, case.h[role], status=403)
    assert _snapshot(db, case.model) == ({}, {})


@pytest.mark.parametrize(("module", "level"), [
    ("sgsi", "read"), ("clients", "none"), ("devices", "none"),
    ("integrations", "none"), ("services", "none"),
])
def test_requires_sgsi_write_and_all_source_permissions(db, http_client, case, module, level):
    changed = _niveles(http_client, case, AD, modules={module: level})
    assert changed.status_code == 200, changed.text
    _sync(http_client, case.model, case.h[AD], status=403)
    assert _snapshot(db, case.model) == ({}, {})


def test_read_access_on_sources_is_sufficient(http_client, case):
    levels = dict.fromkeys(("clients", "devices", "integrations", "services"), "read")
    changed = _niveles(http_client, case, AD, modules=levels)
    assert changed.status_code == 200, changed.text
    _sync(http_client, case.model, case.h[AD], created=1)


def test_inventory_edits_warn_and_manual_elements_cannot_claim_sync_origin(db, http_client, case):
    server = _device(db, "servidor", site=case.site)
    peer = _device(db, "vecino", site=case.site)
    link = _link(db, server, peer, "logical")
    db.commit()
    headers = case.h[AD]
    base = f"{API}/architecture"
    _sync(http_client, case.model, headers, created=4)
    elements, links = _snapshot(db, case.model)
    node = elements["devices", str(server)].id
    for path, payload in [
        (f"elements/{node}", {"name": "Modificado"}),
        (f"relationships/{links[link].id}", {"label": "Modificada"}),
    ]:
        result = http_client.put(f"{base}/{path}", headers=headers, json=payload)
        assert result.status_code == 409, result.text
        assert "inventario" in result.json()["detail"].lower()
        deletion = http_client.delete(f"{base}/{path}", headers=headers)
        assert deletion.status_code == 409, deletion.text

    path = f"{base}/models/{case.model}/elements"
    manual = {"layer": "technology", "element_type": "Node", "name": "Manual"}
    marker = {"properties_json": {"inventory_sync": True}}
    result = http_client.post(path, headers=headers, json=manual | marker)
    assert result.status_code == 422, result.text
    created = http_client.post(path, headers=headers, json=manual)
    assert created.status_code == 201, created.text
    path = f"{base}/elements/{created.json()['id']}"
    result = http_client.put(path, headers=headers, json=marker)
    assert result.status_code == 422, result.text
    result = http_client.put(path, headers=headers, json={"name": "Manual editado"})
    assert result.status_code == 200, result.text
    assert result.json()["name"] == "Manual editado"
    _sync(http_client, case.model, headers, unchanged=4)
