"""Repositorios de un proyecto: quién los ve, quién los cambia y qué direcciones valen."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from tests.conftest import API
from tests.test_ideas_de_proyecto import _org

pytestmark = pytest.mark.usefixtures("seed_data")
REPO = {"name": "Sistema", "url": "https://github.com/empresa/sistema.git"}


def _con_proyecto(db):
    e = _org(db)
    area = db.execute(select(Project.__table__.metadata.tables["services"].c.area_id).where(
        Project.__table__.metadata.tables["services"].c.id == e.servicio)).scalar()
    p = Project(organization_id=e.org, line_id=e.dev, service_id=e.servicio, project_type_id=e.tipo, area_id=area,
                client_id=e.cliente, name="Proyecto")
    db.add(p)
    db.flush()
    e.url = f"{API}/projects/{p.id}/repositories"
    e.proyecto = p.id
    db.commit()
    return e


@pytest.fixture
def e(db):
    return _con_proyecto(db)


def test_alta_lista_repetido_y_baja(http_client, db, e):
    r = http_client.post(e.url, json=REPO, headers=e.h["dev"])
    assert r.status_code == 201 and r.json()["url"] == "https://github.com/empresa/sistema", r.text
    assert http_client.post(e.url, json=REPO, headers=e.h["dev"]).status_code == 409
    assert http_client.get(e.url, headers=e.h["sup"]).json() == [r.json()]
    assert http_client.delete(f"{API}/projects/{e.proyecto}", headers=e.h["sup"]).status_code == 409
    assert http_client.delete(f"{e.url}/{r.json()['id']}", headers=e.h["sec"]).status_code == 404
    assert http_client.delete(f"{e.url}/{r.json()['id']}", headers=e.h["dev"]).status_code == 204
    assert http_client.get(e.url, headers=e.h["sup"]).json() == []
    acciones = db.scalars(select(AuditLog.action).where(AuditLog.organization_id == e.org).order_by(AuditLog.id)
                          .execution_options(todas_las_lineas=True)).all()
    assert acciones == ["project_repository.created", "project_repository.deleted"]


@pytest.mark.parametrize("url", [
    "http://github.com/a/b", "https://usuario:clave@github.com/a/b", "https://github.com/a/b?token=x",
    "https://github.com/a/b#x", "git@github.com:a/b.git", "javascript:alert(1)", "https://[mal", "",
])
def test_direcciones_que_no_valen(http_client, e, url):
    assert http_client.post(e.url, json={**REPO, "url": url}, headers=e.h["sup"]).status_code == 422


def test_quien_los_ve(http_client, db, e):
    http_client.post(e.url, json=REPO, headers=e.h["sup"])
    assert http_client.get(e.url).status_code == 401
    assert http_client.get(e.url, headers=e.h["cli"]).status_code == 403
    assert http_client.get(e.url, headers=e.h["sec"]).status_code == 404
    assert http_client.get(e.url, headers=e.h["colab"]).status_code == 404
    colab = db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == "colab")
                      .execution_options(todas_las_lineas=True))
    db.add(ProjectMember(project_id=e.proyecto, user_id=colab))
    db.commit()
    assert len(http_client.get(e.url, headers=e.h["colab"]).json()) == 1
    assert http_client.post(e.url, json=REPO, headers=e.h["colab"]).status_code == 403


def test_otra_organizacion_no_existe(http_client, db, e):
    otra = _con_proyecto(db)
    i = http_client.post(e.url, json=REPO, headers=e.h["sup"]).json()["id"]
    assert http_client.get(e.url, headers=otra.h["sup"]).status_code == 404
    assert http_client.post(e.url, json={**REPO, "name": "Otro"}, headers=otra.h["sup"]).status_code == 404
    # Ni a través de un proyecto propio.
    assert http_client.delete(f"{otra.url}/{i}", headers=otra.h["sup"]).status_code == 404


def test_estructura_del_catalogo(http_client, db, e):
    assert http_client.post(e.url, json={**REPO, "template_code": "inventada"}, headers=e.h["dev"]).status_code == 422
    r = http_client.post(e.url, json={**REPO, "template_code": "nextjs-fastapi"}, headers=e.h["dev"])
    assert r.status_code == 201 and r.json()["template_code"] == "nextjs-fastapi", r.text
    ruta = f"{e.url}/{r.json()['id']}"
    otra = _con_proyecto(db)
    for quien, espera in (("dev", 200), ("sec", 404), ("colab", 403), ("cli", 403)):
        assert http_client.put(ruta, json={"name": "Otro"}, headers=e.h[quien]).status_code == espera
    assert http_client.put(ruta, json={"name": "Otro"}, headers=otra.h["sup"]).status_code == 404
    d = http_client.get(e.url, headers=e.h["sup"]).json()[0]
    assert (d["name"], d["template_code"], d["url"]) == ("Otro", None, "https://github.com/empresa/sistema")
    # Desde que el enlace se edita (pedir acceso), la dirección también cambia.
    r = http_client.put(ruta, json={"name": "Otro", "url": "https://otro.example"}, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["url"] == "https://otro.example", r.text
