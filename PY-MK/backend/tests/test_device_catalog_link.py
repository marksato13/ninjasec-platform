"""29-P3. El modelo guardado prevalece sobre el texto libre del inventario."""

from datetime import date
from uuid import uuid4

import pytest

from app.db.models.catalog_device import CatalogDevice
from app.db.models.catalog_device_link import CatalogDeviceLink
from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.project_member import ProjectMember
from app.modules.collection.services.collection_service import CollectionService
from tests.conftest import API
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CO, _escenario
from tests.test_risks import _client

pytestmark = pytest.mark.usefixtures("seed_data")
CATALOG = f"{API}/catalog/devices"


@pytest.fixture
def inventory(db):
    case = _escenario(db)
    site = ClientSite(client_id=case.c, name="Sede de prueba")
    db.add(site)
    db.commit()
    case.site = site.id
    case.brand = f"Marca-{uuid4().hex[:8]}"
    return case


def _model(db, brand, model, end=None):
    row = CatalogDevice(slug=f"modelo-{uuid4().hex}", brand=brand, model=model, category="switch", eol_date=end)
    db.add(row)
    db.flush()
    if end:
        db.add(CatalogDeviceLink(
            catalog_device_id=row.id, link_type="eol_notice", url=f"https://avisos.example.test/{row.id}",
        ))
    db.commit()
    return row.id


def _device(db, site, host, brand, model):
    device = Device(site_id=site, hostname=host, vendor=brand, model=model)
    db.add(device)
    db.commit()
    return device.id


def _report(http_client, case):
    result = http_client.get(f"{CATALOG}/renewal", headers=case.h[AD], params={"client_id": case.c})
    assert result.status_code == 200, result.text
    items = result.json()["items"]
    by_id = {item["device_id"]: item for item in items}
    assert len(items) == len(by_id)
    return by_id


def _count(http_client, headers, model_id):
    result = http_client.get(f"{CATALOG}/{model_id}", headers=headers)
    assert result.status_code == 200, result.text
    return result.json()["instance_count"]


def test_link_is_nullable_and_restricts_deletion_of_referenced_models():
    column = Device.__table__.c.catalog_device_id
    assert column.nullable
    [foreign_key] = column.foreign_keys
    assert foreign_key.target_fullname == "catalog_devices.id"
    assert foreign_key.ondelete == "RESTRICT"


def test_inventory_create_and_partial_edits_resolve_each_new_pair(db, http_client, inventory):
    brand, headers = inventory.brand, inventory.h[AD]
    first = _model(db, f" {brand.upper()} ", " MX-1 ")
    second = _model(db, brand, "MX-2")
    third = _model(db, f"{brand}-B", "MX-2")
    payload = {"site_id": inventory.site, "hostname": "equipo", "vendor": brand, "model": "mx-1"}
    created = http_client.post(f"{API}/devices/", headers=headers, json=payload)
    assert created.status_code == 201, created.text
    device_id = created.json()["id"]
    assert db.get(Device, device_id).catalog_device_id == first

    for patch, expected in [
        ({"model": " mx-2 "}, second), ({"vendor": f"{brand}-B"}, third),
        ({"model": "MX2"}, None), ({"model": "MX-2"}, third), ({"vendor": None}, None),
    ]:
        result = http_client.patch(f"{API}/devices/{device_id}", headers=headers, json=patch)
        assert result.status_code == 200, result.text
        db.expire_all()
        assert db.get(Device, device_id).catalog_device_id == expected


def test_collection_links_new_devices_and_recomputes_on_model_change(db, inventory):
    first = _model(db, inventory.brand, "Equipo A")
    second = _model(db, inventory.brand, "Equipo B")
    integration = _integration(db, inventory.org)
    service = CollectionService(db)
    ids = set()
    for model, expected in [("Equipo A", first), (" EQUIPO B ", second), ("otro", None)]:
        payload = {"devices": [{"hostname": "equipo-colectado", "vendor": inventory.brand, "model": model}]}
        [device] = service.register_collection_result(integration, payload)
        db.refresh(device)
        ids.add(device.id)
        assert device.catalog_device_id == expected
    assert len(ids) == 1


def test_link_survives_rename_and_beats_new_model_with_original_name(db, http_client, inventory):
    brand, headers = inventory.brand, inventory.h[AD]
    original = _model(db, brand, "Origen", date(2000, 1, 1))
    device_id = _device(db, inventory.site, "equipo-vinculado", brand, "Origen")
    db.get(CatalogDevice, original).model = "Nombre corregido"
    db.commit()
    replacement = _model(db, brand, "Origen", date(2099, 1, 1))

    # Editar otro atributo no debe perder el modelo original aunque ahora el texto apunte a otro.
    result = http_client.patch(f"{API}/devices/{device_id}", headers=headers, json={"hostname": "renombrado"})
    assert result.status_code == 200, result.text
    db.expire_all()
    assert db.get(Device, device_id).catalog_device_id == original
    item = _report(http_client, inventory)[device_id]
    assert (item["link_source"], item["catalog_id"], item["status"]) == ("linked", original, "expired")
    assert item["eol_date"] == "2000-01-01"
    assert item["notice_url"] == f"https://avisos.example.test/{original}"
    assert _count(http_client, headers, original) == 1
    assert _count(http_client, headers, replacement) == 0
    alerts = http_client.get(f"{API}/alerts/active", headers=headers, params={"client_id": inventory.c})
    assert alerts.status_code == 200, alerts.text
    assert [(a["entity_id"], a["type"]) for a in alerts.json() if a["type"].startswith("device_eol_")] == [
        (device_id, "device_eol_expired"),
    ]


def test_legacy_match_is_read_only_and_never_selects_an_ambiguous_model(db, http_client, inventory):
    brand, headers = inventory.brand, inventory.h[AD]
    legacy = _device(db, inventory.site, "anterior", f" {brand} ", " mx-3 ")
    assert db.get(Device, legacy).catalog_device_id is None
    model = _model(db, brand.upper(), "MX-3")
    item = _report(http_client, inventory)[legacy]
    assert (item["link_source"], item["catalog_id"], item["status"]) == ("match", model, "unverified")
    assert _count(http_client, headers, model) == 1
    db.expire_all()
    assert db.get(Device, legacy).catalog_device_id is None

    twin = _model(db, f" {brand} ", "mx-3", date(2000, 1, 1))
    new = _device(db, inventory.site, "nuevo", brand, "MX-3")
    rows = _report(http_client, inventory)
    assert set(rows) == {legacy, new}
    for device_id, row in rows.items():
        assert row["status"] == "ambiguous"
        assert all(row[field] is None for field in ("link_source", "catalog_id", "eol_date", "notice_url"))
        assert db.get(Device, device_id).catalog_device_id is None
    for model_id in (model, twin):
        assert _count(http_client, headers, model_id) == 0


def test_empty_fields_do_not_link_even_when_the_catalog_contains_blanks(db, http_client, inventory):
    empty = _model(db, inventory.brand, " ")
    for index, model in enumerate((None, "", " ", "sin coincidencia")):
        device_id = _device(db, inventory.site, f"equipo-{index}", inventory.brand, model)
        assert db.get(Device, device_id).catalog_device_id is None
    rows = _report(http_client, inventory)
    assert len(rows) == 4
    for item in rows.values():
        assert (item["status"], item["catalog_id"], item["link_source"]) == ("unmatched", None, None)
    assert _count(http_client, inventory.h[AD], empty) == 0


def test_detail_limits_both_saved_links_and_legacy_matches_to_visible_clients(db, http_client, inventory):
    foreign = _escenario(db)
    other = _client(db, inventory.org, "sin asignar")
    second = ClientSite(client_id=other.id, name="Otra sede")
    outside = ClientSite(client_id=foreign.c, name="Sede externa")
    db.add_all([second, outside, ProjectMember(project_id=inventory.p, user_id=inventory.u[CO])])
    db.commit()
    sites = [inventory.site, second.id, outside.id]
    for index, site in enumerate(sites):
        _device(db, site, f"anterior-{index}", inventory.brand, "Serie")
    model = _model(db, inventory.brand, "Serie")
    for index, site in enumerate(sites):
        _device(db, site, f"nuevo-{index}", inventory.brand, "Serie")

    assert _count(http_client, inventory.h[AD], model) == 4
    assert _count(http_client, inventory.h[CO], model) == 2
    assert _count(http_client, foreign.h[AD], model) == 2
    assert sorted(row["link_source"] for row in _report(http_client, inventory).values()) == ["linked", "match"]
