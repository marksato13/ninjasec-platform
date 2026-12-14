"""Un permiso de Comercial no sustituye el del módulo que se consulta o se cambia."""
from datetime import timedelta

import pytest

from app.db.models.area import Area
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode
from app.db.models.lead import Lead
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_modulos_por_persona import AD, SA, _escenario
from tests.test_solicitud_a_proyecto import _escenario as solicitud
from tests.work_orders_util import hoy

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def e(db):
    return _escenario(db)


def access(c, e, **modules):
    assert _niveles(c, e, AD, modules=modules).status_code == 200


@pytest.mark.parametrize("role", list(RoleCode))
def test_internal_catalog_is_staff_only(http_client, role, e):
    for section in ("leads/", "solutions", "project-ideas"):
        response = http_client.get(f"{API}/{section}", headers=e.h[role])
        assert response.status_code == (200 if role in (AD, SA) else 403), (role, section, response.status_code)


def test_linked_records_respect_their_sources(http_client, e):
    c, h = http_client, e.h[AD]
    base = f"{API}/solutions"
    sid = c.post(base, headers=h, json={"name": "Asesoría"}).json()["id"]
    contact = {"contact_name": "Persona", "phone": "123456789"}
    prospects = f"{base}/{sid}/prospects"
    lid = c.post(prospects, headers=h, json=contact).json()["prospects"][0]["id"]
    related = f"{base}/{sid}/items"
    assert c.put(related, headers=h, json={"lead_ids": [lid], "project_ids": [e.p]}).status_code == 200
    access(c, e, clients="none", leads="read")
    row = c.get(base, headers=h).json()[0]
    assert row["projects"][0]["client_name"] is None and row["projects"][0]["client_id"] is None
    assert row["prospects"][0]["id"] == lid
    assert c.post(prospects, headers=h, json=contact).status_code == 403
    access(c, e, leads="none", projects="none")
    row = c.get(base, headers=h).json()[0]
    assert row["projects"] == row["prospects"] == []
    assert c.put(related, headers=h, json={"lead_ids": [], "project_ids": []}).status_code == 403
    assert c.get(f"{base}/related/{e.p}", headers=h).status_code == 403
    original = c.get(base, headers=e.h[SA]).json()[0]
    assert original["projects"][0]["id"] == e.p and original["prospects"][0]["id"] == lid


def test_conversion_requires_destination_write(http_client, e, db):
    c, h = http_client, e.h[AD]
    access(c, e, clients="read", projects="read")
    for path in ("project-ideas/1/convert", "services/requests/1/convert"):
        assert c.post(f"{API}/{path}", headers=h, json={"project_type_id": 1}).status_code == 403
    lead = Lead(organization_id=e.org, contact_name="Prueba", email="contacto@example.com")
    db.add(lead)
    db.commit()
    url = f"{API}/leads/{lead.id}"
    assert c.post(f"{url}/convert", headers=h).status_code == 403
    db.refresh(lead)
    assert lead.converted_client_id is None
    assert c.post(f"{url}/convert", headers=e.h[SA]).status_code == 201
    assert c.patch(url, headers=h, json={"status": "NEW"}).status_code == 409


def test_clients_do_not_grant_user_management(http_client, e):
    c, h = http_client, e.h[AD]
    url = f"{API}/clients/{e.c}/access"
    access(c, e, users="read")
    assert c.get(url, headers=h).status_code == 200
    assert c.post(url, headers=h, json={"user_id": 99999}).status_code == 403
    access(c, e, users="none")
    assert c.get(url, headers=h).status_code == 403
    assert c.get(f"{url}/candidates", headers=h).status_code == 403


def test_internal_approval_requires_order_write(http_client, e):
    c, h = http_client, e.h[AD]
    url = f"{API}/work-requests"
    rid = c.post(url, headers=h, json={"client_id": e.c, "title": "Prueba de visita"}).json()["id"]
    assert c.post(f"{url}/{rid}/status", headers=h, json={"status": "reviewing"}).status_code == 200
    qid = c.post(f"{url}/{rid}/quotes", headers=h, json={
        "valid_until": (hoy() + timedelta(days=5)).isoformat(),
        "items": [{"kind": "labor", "description": "Visita", "quantity": "1", "unit_price": "20.00"}],
    }).json()["id"]
    quote = f"{API}/quotes/{qid}"
    assert c.post(f"{quote}/send", headers=h).status_code == 200
    access(c, e, **{"work-orders": "read"})
    assert c.post(f"{quote}/decision", headers=h, json={"decision": "approved"}).status_code == 403
    original = c.get(quote, headers=e.h[SA]).json()
    assert original["status"] == "sent" and original["work_order_id"] is None
    access(c, e, clients="none")
    assert c.post(url, headers=h, json={"client_id": e.c, "title": "Visita de prueba"}).status_code == 403


def test_area_unblocks_conversion_and_is_audited(http_client, db, e):
    record = solicitud(db, e.org, con_area=False)
    c, h = http_client, e.h[AD]
    url = f"{API}/services/{record['servicio'].id}/area"
    data = {"area_id": record["area"].id}
    access(c, e, services="read")
    assert c.patch(url, headers=h, json=data).status_code == 403
    access(c, e, services=None)
    assert c.patch(url, headers=h, json=data).json()["area_id"] == data["area_id"]
    assert c.patch(url, headers=h, json=data).status_code == 409
    assert db.query(AuditLog).filter_by(organization_id=e.org, action="service.area_assigned").count() == 1
    result = c.post(f"{API}/services/requests/{record['solicitud'].id}/convert",
                    headers=h, json={"project_type_id": record["tipo"].id})
    assert result.status_code == 201 and result.json()["project_id"]


def test_area_on_create_and_isolation(http_client, db, e):
    other = _escenario(db)
    foreign = solicitud(db, other.org)
    local = solicitud(db, e.org)
    inactive = Area(name="Anterior", slug="anterior", organization_id=e.org, is_active=False)
    db.add(inactive)
    db.commit()
    url = f"{API}/services/"
    assert http_client.patch(f"{url}{other.s}/area", headers=e.h[SA],
                             json={"area_id": local["area"].id}).status_code == 404
    for area, expected in ((foreign["area"], 404), (inactive, 409), (local["area"], 201)):
        response = http_client.post(url, headers=e.h[AD], json={
            "area_id": area.id, "title": "Soporte", "slug": "prueba-area"})
        assert response.status_code == expected
        if expected == 201:
            assert response.json()["area_id"] == area.id


def test_services_disabled_hides_contracts_and_preserves_idea(http_client, db, e):
    c, h = http_client, e.h[AD]
    idea = c.post(f"{API}/project-ideas", headers=h,
                  json={"title": "Soporte", "service_id": e.s}).json()
    access(c, e, services="none")
    assert c.get(f"{API}/client-services/", headers=h).status_code == 403
    assert c.post(f"{API}/client-services/", headers=h,
                  json={"client_id": e.c, "service_id": e.s}).status_code == 403
    url = f"{API}/project-ideas/{idea['id']}"
    assert c.put(url, headers=h, json={"service_id": None}).status_code == 403
    assert c.put(url, headers=h, json={"title": "Mesa de ayuda"}).status_code == 200
    assert c.get(f"{API}/project-ideas", headers=e.h[SA]).json()[0]["service_id"] == e.s
