"""Requisito con prueba de aceptación: cobertura, versiones, permisos y códigos que desaparecen."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.acceptance_case import AcceptanceCase, AcceptanceCaseRequirement
from app.db.models.audit_log import AuditLog
from app.db.models.requirement_version import RequirementItem, RequirementVersion
from tests.conftest import API
from tests.test_repositorios_de_proyecto import _con_proyecto

pytestmark = pytest.mark.usefixtures("seed_data")
URL = f"{API}/acceptance-cases"


def _version(db, e, numero, estado, codigos):
    v = RequirementVersion(organization_id=e.org, project_id=e.proyecto, number=numero, status=estado)
    db.add(v)
    db.flush()
    for n, c in enumerate(codigos):
        db.add(RequirementItem(organization_id=e.org, version_id=v.id, code=c, title=f"Requisito {c}", position=n,
                               kind="fuera" if c.startswith("FA") else "funcional"))
    db.commit()
    return v.id


def _montar(db, **k):
    e = _con_proyecto(db)
    c = AcceptanceCase(organization_id=e.org, project_id=e.proyecto, title="Caso", steps="Pasos", expected="Esperado", **k)
    db.add(c)
    db.commit()
    e.caso = c.id
    e.enlace = f"{URL}/{c.id}/requirements"
    e.cobertura = f"{URL}/projects/{e.proyecto}/coverage"
    return e


@pytest.fixture
def e(db):
    return _montar(db)


def _enlaces(db, e):
    return db.scalars(select(AcceptanceCaseRequirement.requirement_code).where(AcceptanceCaseRequirement.organization_id == e.org)
                      .execution_options(todas_las_lineas=True)).all()


def test_cobertura_y_sustitucion(http_client, db, e):
    vacia = http_client.get(e.cobertura, headers=e.h["sup"]).json()
    assert vacia == {"version_number": None, "version_status": None, "uncovered": 0, "items": []}
    _version(db, e, 1, "aprobado", ["RF-01", "RF-02", "FA-01"])
    r = http_client.put(e.enlace, json={"codes": ["RF-01", "RF-01"]}, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["cases"][0]["requirement_codes"] == ["RF-01"], r.text
    d = http_client.get(e.cobertura, headers=e.h["sup"]).json()
    assert [(i["code"], i["case_ids"]) for i in d["items"]] == [("RF-01", [e.caso]), ("RF-02", [])] and d["uncovered"] == 1
    http_client.put(e.enlace, json={"codes": ["RF-02"]}, headers=e.h["sup"])
    assert _enlaces(db, e) == ["RF-02"]
    http_client.put(e.enlace, json={"codes": []}, headers=e.h["sup"])
    assert _enlaces(db, e) == []
    acciones = db.scalars(select(AuditLog.action).where(AuditLog.organization_id == e.org)).all()
    assert acciones == ["acceptance_case.requirements_updated"] * 3


def test_manda_la_ultima_aprobada_y_el_enlace_sobrevive(http_client, db, e):
    _version(db, e, 1, "aprobado", ["RF-01"])
    http_client.put(e.enlace, json={"codes": ["RF-01"]}, headers=e.h["sup"])
    v2 = _version(db, e, 2, "borrador", ["RF-01", "RF-02"])
    d = http_client.get(e.cobertura, headers=e.h["sup"]).json()
    assert (d["version_number"], d["uncovered"]) == (1, 0)
    db.get(RequirementVersion, v2).status = "aprobado"
    db.commit()
    d = http_client.get(e.cobertura, headers=e.h["sup"]).json()
    assert (d["version_number"], d["uncovered"]) == (2, 1)


def test_sin_aprobada_se_mira_la_ultima(http_client, db, e):
    _version(db, e, 1, "observado", ["RF-01"])
    _version(db, e, 2, "borrador", ["RF-01", "RF-02"])
    d = http_client.get(e.cobertura, headers=e.h["sup"]).json()
    assert (d["version_number"], d["version_status"], d["uncovered"]) == (2, "borrador", 2)


def test_un_codigo_quitado_se_suelta_y_otro_se_queda(http_client, db, e):
    _version(db, e, 1, "aprobado", ["RF-01"])
    v2 = _version(db, e, 2, "borrador", ["RF-01", "RF-02"])
    http_client.put(e.enlace, json={"codes": ["RF-01", "RF-02"]}, headers=e.h["sup"])
    uno, dos = db.scalars(select(RequirementItem.id).where(RequirementItem.version_id == v2).order_by(RequirementItem.code)).all()
    assert http_client.delete(f"{API}/requirements/items/{uno}", headers=e.h["sup"]).status_code == 200
    assert sorted(_enlaces(db, e)) == ["RF-01", "RF-02"]  # sigue en la versión 1
    assert http_client.delete(f"{API}/requirements/items/{dos}", headers=e.h["sup"]).status_code == 200
    assert _enlaces(db, e) == ["RF-01"]


def test_borrar_el_borrador_suelta_sus_codigos(http_client, db, e):
    v = _version(db, e, 1, "borrador", ["RF-01"])
    http_client.put(e.enlace, json={"codes": ["RF-01"]}, headers=e.h["sup"])
    assert http_client.delete(f"{API}/requirements/versions/{v}", headers=e.h["sup"]).status_code == 200
    assert _enlaces(db, e) == []


def test_borrar_el_caso_borra_sus_enlaces(http_client, db, e):
    _version(db, e, 1, "borrador", ["RF-01"])
    http_client.put(e.enlace, json={"codes": ["RF-01"]}, headers=e.h["sup"])
    assert http_client.delete(f"{URL}/{e.caso}", headers=e.h["sup"]).status_code == 200
    assert _enlaces(db, e) == []


def test_un_caso_aprobado_se_puede_enlazar(http_client, db):
    e = _montar(db, status="aprobado")
    _version(db, e, 1, "aprobado", ["RF-01"])
    r = http_client.put(e.enlace, json={"codes": ["RF-01"]}, headers=e.h["sup"])
    assert r.status_code == 200 and r.json()["cases"][0]["status"] == "aprobado"


@pytest.mark.parametrize("codigo", ["RF-99", "FA-01"])
def test_codigos_que_no_valen(http_client, db, e, codigo):
    _version(db, e, 1, "aprobado", ["RF-01", "FA-01"])
    assert http_client.put(e.enlace, json={"codes": ["RF-01", codigo]}, headers=e.h["sup"]).status_code == 404
    assert _enlaces(db, e) == []


def test_lo_ajeno_no_existe(http_client, db, e):
    otra = _montar(db)
    _version(db, otra, 1, "aprobado", ["RF-07"])
    _version(db, e, 1, "aprobado", ["RF-01"])
    # Un código de otro proyecto.
    assert http_client.put(e.enlace, json={"codes": ["RF-07"]}, headers=e.h["sup"]).status_code == 404
    for quien, base in ((otra.h["sup"], e), (e.h["sec"], e), (e.h["colab"], e), (e.h["cli"], e)):
        assert http_client.put(base.enlace, json={"codes": []}, headers=quien).status_code == 404
        assert http_client.get(base.cobertura, headers=quien).status_code == 404
    assert http_client.get(e.cobertura).status_code == 401
