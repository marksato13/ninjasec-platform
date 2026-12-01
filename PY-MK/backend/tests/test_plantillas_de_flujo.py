"""Procedimientos versionados: catálogo, borrador, publicación y permisos."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.plantillas.catalogo import FLUJOS, STACKS
from tests.conftest import API
from tests.test_ideas_de_proyecto import _org

pytestmark = pytest.mark.usefixtures("seed_data")
URL = f"{API}/workflow-templates"
PASO = {"code": "uno", "title": "Primer paso", "phase": "diagnostico", "closure_rule": "El cliente confirma"}
DATOS = {"code": "propio", "name": "Procedimiento", "formality": "media", "steps": [PASO]}
SIN_CODIGO = {k: v for k, v in DATOS.items() if k != "code"}


@pytest.fixture
def e(db):
    return _org(db)


def _crear(c, e, **datos):
    return c.post(URL, json={**DATOS, **datos}, headers=e.h["sup"])


def test_catalogo_entra_una_vez_y_en_borrador(http_client, e):
    r = http_client.post(f"{URL}/catalog", headers=e.h["sup"])
    assert r.status_code == 200, r.text
    assert {x["code"] for x in r.json()} == {f.code for f in FLUJOS} and {x["status"] for x in r.json()} == {"draft"}
    assert all(x["steps"] for x in r.json())
    otra_vez = http_client.post(f"{URL}/catalog", headers=e.h["sup"]).json()
    assert [x["id"] for x in otra_vez] == [x["id"] for x in r.json()]


def test_stacks(http_client, e):
    r = http_client.get(f"{URL}/stacks", headers=e.h["dev"])
    assert r.status_code == 200 and [x["code"] for x in r.json()] == [s.code for s in STACKS]
    assert all(x["folders"] for x in r.json())
    assert http_client.get(f"{URL}/stacks", headers=e.h["colab"]).status_code == 200
    assert http_client.get(f"{URL}/stacks", headers=e.h["cli"]).status_code == 403


def test_recorrido_de_versiones(http_client, db, e):
    uno = _crear(http_client, e).json()["id"]
    assert _crear(http_client, e).status_code == 409
    assert http_client.post(f"{URL}/{uno}/versions", headers=e.h["sup"]).status_code == 409
    r = http_client.post(f"{URL}/{uno}/publish", headers=e.h["sup"])
    assert r.status_code == 200 and r.json()["status"] == "published", r.text
    # Publicada no se edita, no se borra y no se publica otra vez.
    assert http_client.put(f"{URL}/{uno}", json=SIN_CODIGO, headers=e.h["sup"]).status_code == 409
    assert http_client.delete(f"{URL}/{uno}", headers=e.h["sup"]).status_code == 409
    assert http_client.post(f"{URL}/{uno}/publish", headers=e.h["sup"]).status_code == 409
    dos = http_client.post(f"{URL}/{uno}/versions", headers=e.h["sup"]).json()
    assert (dos["version"], dos["status"], [p["code"] for p in dos["steps"]]) == (2, "draft", ["uno"])
    pasos = [PASO, {**PASO, "code": "dos", "phase": "planificacion"}]
    r = http_client.put(f"{URL}/{dos['id']}", json={**SIN_CODIGO, "steps": pasos}, headers=e.h["sup"])
    assert [(p["code"], p["position"]) for p in r.json()["steps"]] == [("uno", 1), ("dos", 2)], r.text
    http_client.post(f"{URL}/{dos['id']}/publish", headers=e.h["sup"])
    lista = http_client.get(URL, headers=e.h["dev"]).json()
    assert [(x["version"], x["status"], len(x["steps"])) for x in lista] == [(2, "published", 2), (1, "retired", 1)]
    assert http_client.post(f"{URL}/{dos['id']}/retire", headers=e.h["sup"]).json()["status"] == "retired"
    assert http_client.post(f"{URL}/{dos['id']}/retire", headers=e.h["sup"]).status_code == 409
    acciones = db.scalars(select(AuditLog.action).where(AuditLog.organization_id == e.org).order_by(AuditLog.id)
                          .execution_options(todas_las_lineas=True)).all()
    assert [a.split(".")[1] for a in acciones] == ["created", "published", "version_opened", "updated", "published", "retired"]


def test_un_borrador_se_quita(http_client, e):
    i = _crear(http_client, e).json()["id"]
    assert http_client.delete(f"{URL}/{i}", headers=e.h["sup"]).status_code == 204
    assert http_client.get(URL, headers=e.h["sup"]).json() == []


def test_sin_paso_obligatorio_no_se_publica(http_client, e):
    i = _crear(http_client, e, steps=[{**PASO, "required": False}]).json()["id"]
    assert http_client.post(f"{URL}/{i}/publish", headers=e.h["sup"]).status_code == 409


@pytest.mark.parametrize("mal", [
    {"code": "Con Espacios"}, {"formality": "otra"}, {"steps": [PASO, PASO]}, {"steps": [{**PASO, "phase": "otra"}]},
    {"steps": [{**PASO, "phase": "planificacion"}, {**PASO, "code": "dos"}]}, {"name": "  "},
])
def test_lo_que_no_vale(http_client, e, mal):
    assert _crear(http_client, e, **mal).status_code == 422


def test_permisos_y_otra_organizacion(http_client, db, e):
    otra = _org(db)
    i = _crear(http_client, e, service_id=e.servicio).json()["id"]
    assert http_client.get(URL).status_code == 401
    for quien in ("colab", "cli"):
        assert http_client.get(URL, headers=e.h[quien]).status_code == 403
    for quien, espera in ((e.h["dev"], 403), (otra.h["sup"], 404)):
        assert http_client.put(f"{URL}/{i}", json=SIN_CODIGO, headers=quien).status_code == espera
        assert http_client.delete(f"{URL}/{i}", headers=quien).status_code == espera
        for accion in ("publish", "retire", "versions"):
            assert http_client.post(f"{URL}/{i}/{accion}", headers=quien).status_code == espera
    assert http_client.post(f"{URL}/catalog", headers=e.h["dev"]).status_code == 403
    assert http_client.get(URL, headers=otra.h["sup"]).json() == []
    assert _crear(http_client, e, code="ajeno", service_id=otra.servicio).status_code == 404


def test_un_servicio_con_plantilla_no_se_borra(http_client, e):
    i = _crear(http_client, e, service_id=e.servicio).json()["id"]
    ruta = f"{API}/services/{e.servicio}"
    assert http_client.delete(ruta, headers=e.h["sup"]).status_code == 409
    assert http_client.get(URL, headers=e.h["sup"]).json()[0]["service_id"] == e.servicio
    http_client.delete(f"{URL}/{i}", headers=e.h["sup"])
    assert http_client.delete(ruta, headers=e.h["sup"]).status_code == 200
