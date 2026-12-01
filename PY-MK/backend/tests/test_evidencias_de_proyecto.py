"""Evidencias de un proyecto: quién las ve, quién las cambia, qué enlaces valen y qué recibe el cliente."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.db.models.client_profile import ClientProfile
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from tests.conftest import API
from tests.test_repositorios_de_proyecto import _con_proyecto
from tests.test_requisitos_de_un_caso import _version

pytestmark = pytest.mark.usefixtures("seed_data")
EV = {"kind": "prototipo", "title": "Recorrido de la semana", "url": "https://www.figma.com/design/abc/Flujo?node-id=1-2",
      "tool": "Figma"}


def _usuario(db, e, quien):
    return db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == quien)
                     .execution_options(todas_las_lineas=True))


def _montar(db):
    e = _con_proyecto(db)
    e.url = f"{API}/projects/{e.proyecto}/evidence"
    db.add(ProjectMember(project_id=e.proyecto, user_id=_usuario(db, e, "colab")))
    db.add(ClientProfile(user_id=_usuario(db, e, "cli"), client_id=e.cliente))
    db.commit()
    return e


@pytest.fixture
def e(db):
    return _montar(db)


def _crear(http_client, e, quien="dev", **k):
    r = http_client.post(e.url, json={**EV, **k}, headers=e.h[quien])
    assert r.status_code == 201, r.text
    return r.json()["items"][-1]


def test_alta_edicion_baja_y_auditoria(http_client, db, e):
    ev = _crear(http_client, e)
    assert (ev["kind"], ev["tool"], ev["url"], ev["client_visible"]) == ("prototipo", "Figma", EV["url"], False)
    assert http_client.delete(f"{API}/projects/{e.proyecto}", headers=e.h["sup"]).status_code == 409
    r = http_client.put(f"{e.url}/{ev['id']}", json={**EV, "tool": "Claude Design"}, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["items"][0]["tool"] == "Claude Design", r.text
    r = http_client.delete(f"{e.url}/{ev['id']}", headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["items"] == []
    acciones = db.scalars(select(AuditLog.action).where(AuditLog.organization_id == e.org).order_by(AuditLog.id)
                          .execution_options(todas_las_lineas=True)).all()
    assert acciones == [f"project_evidence.{a}" for a in ("created", "updated", "deleted")]


@pytest.mark.parametrize("url", [
    "http://github.com/a", "https://u:c@github.com/a", "https://x.com/a?token=b", "https://x.com/a?node-id=1&key=2",
    "https://x.com/a#access_token=b", "javascript:alert(1)", "https://[mal", "https://x.com:mal/", "https://x.com/a b", "",
    "https://x.com/ghp_abcdefghijklmnop1234",
])
def test_enlaces_que_no_valen(http_client, e, url):
    assert http_client.post(e.url, json={**EV, "url": url}, headers=e.h["sup"]).status_code == 422


def test_enlace_a_una_linea_de_github(http_client, e):
    url = "https://github.com/empresa/sistema/blob/develop/docs/01-requisitos.md#L10-L20"
    assert _crear(http_client, e, url=url)["url"] == url


def test_el_cliente_solo_recibe_las_que_se_le_muestran(http_client, db, e):
    _crear(http_client, e)
    _version(db, e, 1, "aprobado", ["RF-01"])
    _version(db, e, 2, "borrador", ["RF-01", "RF-02"])
    _crear(http_client, e, title="Vista", client_visible=True, requirement_code="RF-01")
    _crear(http_client, e, title="Nueva", client_visible=True, requirement_code="RF-02")
    d = http_client.get(e.url, headers=e.h["cli"]).json()
    assert (d["can_add"], d["can_share"]) == (False, False)
    assert [(i["title"], i["requirement_code"]) for i in d["items"]] == [("Vista", "RF-01"), ("Nueva", None)]
    assert set(d["items"][0]) == {"id", "kind", "title", "url", "tool", "requirement_code"}
    ruta = f"{e.url}/{d['items'][0]['id']}"
    assert http_client.post(e.url, json=EV, headers=e.h["cli"]).status_code == 403
    assert http_client.put(ruta, json=EV, headers=e.h["cli"]).status_code == 403
    assert http_client.delete(ruta, headers=e.h["cli"]).status_code == 403


def test_colaborador_cambia_las_suyas_y_no_las_muestra(http_client, e):
    suya = _crear(http_client, e, "colab")
    ajena = _crear(http_client, e)
    assert [i["can_edit"] for i in http_client.get(e.url, headers=e.h["colab"]).json()["items"]] == [True, False]
    assert http_client.put(f"{e.url}/{ajena['id']}", json=EV, headers=e.h["colab"]).status_code == 403
    assert http_client.post(e.url, json={**EV, "client_visible": True}, headers=e.h["colab"]).status_code == 403
    ruta = f"{e.url}/{suya['id']}"
    assert http_client.put(ruta, json={**EV, "client_visible": True}, headers=e.h["colab"]).status_code == 403
    assert http_client.put(ruta, json={**EV, "client_visible": True}, headers=e.h["dev"]).status_code == 200
    # Mostrada al cliente, deja de ser suya para cambiarla.
    assert http_client.put(ruta, json=EV, headers=e.h["colab"]).status_code == 403
    assert http_client.delete(ruta, headers=e.h["colab"]).status_code == 403


def test_requisito_del_proyecto_y_codigo_que_desaparece(http_client, db, e):
    assert http_client.post(e.url, json={**EV, "requirement_code": "RF-01"}, headers=e.h["dev"]).status_code == 422
    v = _version(db, e, 1, "borrador", ["RF-01"])
    assert _crear(http_client, e, requirement_code="RF-01")["requirement_code"] == "RF-01"
    assert http_client.delete(f"{API}/requirements/versions/{v}", headers=e.h["dev"]).status_code == 200
    assert http_client.get(e.url, headers=e.h["dev"]).json()["items"][0]["requirement_code"] is None


def test_lo_ajeno_no_existe(http_client, db, e):
    ev = _crear(http_client, e)
    otra = _montar(db)
    assert http_client.get(e.url).status_code == 401
    for h in (e.h["sec"], otra.h["sup"], otra.h["colab"], otra.h["cli"]):
        assert http_client.get(e.url, headers=h).status_code == 404
        assert http_client.post(e.url, json=EV, headers=h).status_code == 404
        assert http_client.delete(f"{e.url}/{ev['id']}", headers=h).status_code == 404
    # Ni a través de un proyecto propio.
    assert http_client.put(f"{otra.url}/{ev['id']}", json=EV, headers=otra.h["sup"]).status_code == 404
