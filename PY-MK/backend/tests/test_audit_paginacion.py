"""#107: el listado de auditoría se pagina y sigue aislado por organización."""

from __future__ import annotations

from uuid import uuid4

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.organization import Organization
from tests.conftest import API

URL = f"{API}/audit-logs/"


@pytest.fixture
def h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def _sembrar(db, org_id, cuantos, **extra):
    accion = f"prueba.{uuid4().hex[:8]}"
    db.add_all([AuditLog(organization_id=org_id, action=accion, entity_type="cosa", entity_id=str(n), **extra)
                for n in range(cuantos)])
    db.commit()
    return accion


def test_por_defecto_200_y_nunca_mas_de_1000(db, http_client, seed_data, h):
    _sembrar(db, seed_data["org"].id, 1005)
    assert len(http_client.get(URL, headers=h).json()) == 200
    assert len(http_client.get(URL, params={"limit": 1000}, headers=h).json()) == 1000
    assert len(http_client.get(URL, params={"limit": 5000}, headers=h).json()) == 1000
    assert len(http_client.get(URL, params={"limit": 3}, headers=h).json()) == 3


def test_offset_recorre_sin_repetir_del_mas_reciente_al_mas_antiguo(db, http_client, seed_data, h):
    accion = _sembrar(db, seed_data["org"].id, 7)
    vistos = []
    for salto in (0, 3, 6, 9):
        vistos += [x["entity_id"] for x in http_client.get(
            URL, params={"action": accion, "limit": 3, "offset": salto}, headers=h).json()]
    assert vistos == ["6", "5", "4", "3", "2", "1", "0"]


def test_filtros(db, http_client, seed_data, h):
    accion = _sembrar(db, seed_data["org"].id, 3)
    uno = http_client.get(URL, params={"action": accion, "entity_type": "cosa", "entity_id": "1"}, headers=h).json()
    assert [x["entity_id"] for x in uno] == ["1"]
    assert http_client.get(URL, params={"action": accion, "entity_type": "otra"}, headers=h).json() == []


def test_otra_organizacion_no_se_ve(db, http_client, seed_data, h):
    o = Organization(name=f"Otra {uuid4().hex[:6]}", slug=f"o-{uuid4().hex[:6]}")
    db.add(o)
    db.flush()
    accion = _sembrar(db, o.id, 2)
    assert http_client.get(URL, params={"action": accion}, headers=h).json() == []


@pytest.mark.parametrize("mal", [{"limit": 0}, {"limit": 5001}, {"offset": -1}])
def test_valores_fuera_de_rango_422(http_client, h, mal):
    assert http_client.get(URL, params=mal, headers=h).status_code == 422


def test_quien_puede(http_client, collaborator_token):
    assert http_client.get(URL).status_code == 401
    assert http_client.get(URL, headers={"Authorization": f"Bearer {collaborator_token}"}).status_code == 403
