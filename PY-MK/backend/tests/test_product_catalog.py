"""20-P-03. Alta, cambios parciales y catálogo histórico por organización."""
import pytest

from app.db.models.area import Area
from app.db.models.audit_log import AuditLog
from app.db.models.project import Project
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
URL = f"{API}/products"


def test_alta_edicion_parcial_y_archivado_seguro(db, http_client):
    e = _escenario(db)
    area = Area(organization_id=None, name="Área global de producto", slug=f"compartida-{e.org}")
    db.add(area)
    db.commit()
    data = {"name": "  Diagnóstico web  ", "area_id": area.id, "summary": "  Inicial   "}
    result = http_client.post(URL, headers=e.h[AD], json=data)
    assert result.status_code == 201, result.text
    item = result.json()
    assert item["organization_id"] == e.org
    assert item["is_active"] and item["summary"] == "Inicial"
    assert item["slug"] == "diagnostico-web" and item["name"] == "Diagnóstico web"
    path = f"{URL}/{item['id']}"
    edited = http_client.patch(path, headers=e.h[SA], json={"name": "Diagnóstico integral"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["slug"] == item["slug"]
    assert edited.json()["area_id"] == area.id and edited.json()["summary"] == "Inicial"
    for name in ("Diagnóstico integral", "Diagnóstico web", "Diagnostico-web"):
        assert http_client.post(URL, headers=e.h[AD], json={"name": name}).status_code == 409
    cleared = http_client.patch(path, headers=e.h[AD], json={"area_id": None, "summary": " "})
    assert cleared.json()["area_id"] is None and cleared.json()["summary"] is None
    db.get(Project, e.p).product_id = item["id"]
    db.commit()
    warning = http_client.put(path, headers=e.h[AD], json={"name": "Sin confirmar", "is_active": False})
    assert warning.status_code == 409 and warning.json()["detail"]["in_use_by"] == 1
    listed = http_client.get(URL, headers=e.h[CO]).json()
    assert [(p["name"], p["id"]) for p in listed] == [("Diagnóstico integral", item["id"])]
    archived = http_client.put(path, headers=e.h[AD], json={"is_active": False, "confirm_deactivation": True})
    assert archived.status_code == 200
    assert http_client.get(URL, headers=e.h[CO]).json() == []
    assert http_client.get(f"{URL}/manage", headers=e.h[AD]).json()[0]["is_active"] is False
    assert db.get(Project, e.p).product_id == item["id"]
    assert http_client.put(path, headers=e.h[AD], json={"is_active": True}).json()["is_active"]
    actions = db.query(AuditLog).filter_by(
        organization_id=e.org, entity_type="products", entity_id=str(item["id"])
    ).all()
    assert sorted(i.action for i in actions) == ["products.created"] + ["products.updated"] * 4


def test_areas_aislamiento_y_permisos(db, http_client):
    a, b = _escenario(db), _escenario(db)
    name = {"name": "Producto aislado"}
    own = Area(organization_id=a.org, name="Activa", slug="activa")
    inactive = Area(organization_id=a.org, name="Inactiva", slug="inactiva", is_active=False)
    other = Area(organization_id=b.org, name="Externa", slug="externa")
    db.add_all([own, inactive, other])
    db.commit()
    item = http_client.post(URL, headers=a.h[AD], json={**name, "area_id": own.id}).json()
    path = f"{URL}/{item['id']}"
    assert http_client.post(URL, headers=b.h[AD], json=name).status_code == 201
    assert http_client.patch(path, headers=b.h[SA], json={"summary": "Cambio"}).status_code == 404
    for area in (other, inactive):
        invalid = {"name": "Otro", "area_id": area.id}
        assert http_client.post(URL, headers=a.h[AD], json=invalid).status_code == 404
        assert http_client.patch(path, headers=a.h[SA], json=invalid).status_code == 404
    for role in (CO, CL):
        assert http_client.post(URL, headers=a.h[role], json=name).status_code == 403
        assert http_client.patch(path, headers=a.h[role], json=name).status_code == 403
    for data in ({"organization_id": b.org}, {"slug": "otro"}, {"name": " "}, {"name": None},
                 {"summary": "x" * 256}, {"area_id": -1}, {"area_id": True}):
        assert http_client.post(URL, headers=a.h[AD], json={**name, **data}).status_code == 422
        assert http_client.patch(path, headers=a.h[AD], json=data).status_code == 422
    assert http_client.put(path, headers=a.h[AD], json={"name": "Solo datos"}).status_code == 422
    prior = http_client.put(path, headers=a.h[AD], json={"is_active": True, "name": "Excedente"})
    assert prior.status_code == 200 and prior.json()["name"] == name["name"]
    for data in ({}, {"is_active": None}, {"is_active": False}, {"confirm_deactivation": True}):
        assert http_client.patch(path, headers=a.h[AD], json=data).status_code == 422
    assert http_client.post(URL, headers=a.h[AD], json={"name": "!!!"}).status_code == 422
