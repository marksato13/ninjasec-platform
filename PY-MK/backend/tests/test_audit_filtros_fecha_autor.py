"""16-P-02 y 16-P-03: la auditoría se filtra por rango de fechas y por autor.

Los filtros van en el servidor: el listado devuelve como mucho 1000 filas, así que
filtrar en el navegador sobre una página recortada daría resultados incompletos.
"""

from __future__ import annotations

from datetime import datetime
from uuid import uuid4

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.organization import Organization
from tests.conftest import API

URL = f"{API}/audit-logs/"


@pytest.fixture
def h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def _log(db, org_id, accion, cuando, user_id=None, entity_id="1"):
    db.add(AuditLog(organization_id=org_id, action=accion, entity_type="cosa", entity_id=entity_id,
                    user_id=user_id, created_at=cuando))


def test_rango_de_fechas_inclusivo_por_dias(db, http_client, seed_data, h):
    accion = f"prueba.{uuid4().hex[:8]}"
    org = seed_data["org"].id
    _log(db, org, accion, datetime(2026, 11, 30, 23, 59), entity_id="antes")
    _log(db, org, accion, datetime(2026, 12, 1, 0, 0), entity_id="primero")
    _log(db, org, accion, datetime(2026, 12, 5, 23, 59, 59), entity_id="ultimo")
    _log(db, org, accion, datetime(2026, 12, 6, 0, 0), entity_id="despues")
    db.commit()
    r = http_client.get(URL, params={"action": accion, "date_from": "2026-12-01", "date_to": "2026-12-05"},
                        headers=h)
    assert r.status_code == 200, r.text
    assert [x["entity_id"] for x in r.json()] == ["ultimo", "primero"]
    # Solo uno de los extremos también funciona.
    desde = http_client.get(URL, params={"action": accion, "date_from": "2026-12-06"}, headers=h).json()
    assert [x["entity_id"] for x in desde] == ["despues"]


def test_desde_posterior_a_hasta_es_422(http_client, h):
    r = http_client.get(URL, params={"date_from": "2026-12-05", "date_to": "2026-12-01"}, headers=h)
    assert r.status_code == 422


def test_filtra_por_autor(db, http_client, seed_data, h):
    accion = f"prueba.{uuid4().hex[:8]}"
    org = seed_data["org"].id
    ahora = datetime(2026, 12, 2, 10, 0)
    _log(db, org, accion, ahora, user_id=seed_data["admin"].id, entity_id="del-admin")
    _log(db, org, accion, ahora, user_id=seed_data["collab"].id, entity_id="del-colab")
    db.commit()
    r = http_client.get(URL, params={"action": accion, "user_id": seed_data["collab"].id}, headers=h)
    assert [x["entity_id"] for x in r.json()] == ["del-colab"]


def test_el_autor_de_otra_organizacion_no_trae_sus_registros(db, http_client, seed_data, h):
    otra = Organization(name=f"Otra {uuid4().hex[:6]}", slug=f"o-{uuid4().hex[:6]}")
    db.add(otra)
    db.flush()
    accion = f"prueba.{uuid4().hex[:8]}"
    _log(db, otra.id, accion, datetime(2026, 12, 2), user_id=seed_data["admin"].id)
    db.commit()
    # Aunque el autor exista, el registro es de otra organización: no aparece.
    r = http_client.get(URL, params={"action": accion, "user_id": seed_data["admin"].id}, headers=h)
    assert r.json() == []


def test_la_exportacion_aplica_los_mismos_filtros(db, http_client, seed_data, h):
    r = http_client.get(f"{API}/audit-logs/export",
                        params={"format": "xlsx", "date_from": "2026-12-05", "date_to": "2026-12-01"}, headers=h)
    assert r.status_code == 422
    r = http_client.get(f"{API}/audit-logs/export",
                        params={"format": "xlsx", "user_id": seed_data["collab"].id, "date_from": "2026-12-01"},
                        headers=h)
    assert r.status_code == 200
