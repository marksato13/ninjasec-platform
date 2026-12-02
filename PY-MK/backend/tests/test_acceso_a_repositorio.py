"""Enlace editable de un repositorio y pedidos de acceso: quién pide, quién responde y qué queda auditado."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from tests.conftest import API
from tests.test_repositorios_de_proyecto import REPO, _con_proyecto

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def e(http_client, db):
    e = _con_proyecto(db)
    r = http_client.post(e.url, json=REPO, headers=e.h["sup"])
    assert r.status_code == 201, r.text
    e.repo = r.json()["id"]
    e.colab = db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == "colab")
                        .execution_options(todas_las_lineas=True))
    db.add(ProjectMember(project_id=e.proyecto, user_id=e.colab))
    db.commit()
    e.pedidos = f"{e.url}/access-requests"
    return e


def _acciones(db, org):
    return db.scalars(select(AuditLog.action).where(AuditLog.organization_id == org).order_by(AuditLog.id)
                      .execution_options(todas_las_lineas=True)).all()


def test_el_enlace_se_puede_editar(http_client, db, e):
    nuevo = {"name": "Sistema", "template_code": None, "url": "https://github.com/empresa/otro.git"}
    r = http_client.put(f"{e.url}/{e.repo}", json=nuevo, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["url"] == "https://github.com/empresa/otro", r.text
    # Sin dirección conserva la que tenía.
    r = http_client.put(f"{e.url}/{e.repo}", json={"name": "Renombrado"}, headers=e.h["dev"])
    assert r.json()["url"] == "https://github.com/empresa/otro"
    assert http_client.put(f"{e.url}/{e.repo}", json={**nuevo, "url": "https://github.com/a/b?token=x"},
                           headers=e.h["dev"]).status_code == 422
    assert http_client.put(f"{e.url}/{e.repo}", json=nuevo, headers=e.h["colab"]).status_code == 403
    otro = http_client.post(e.url, json={"name": "Web", "url": "https://github.com/empresa/web"}, headers=e.h["sup"])
    assert http_client.put(f"{e.url}/{otro.json()['id']}", json=nuevo, headers=e.h["sup"]).status_code == 409


def test_pedir_acceso_y_responder(http_client, db, e):
    r = http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "@ana-dev", "note": "Para el frontend"},
                         headers=e.h["colab"])
    assert r.status_code == 201, r.text
    pedido = r.json()
    assert pedido["github_user"] == "ana-dev" and pedido["status"] == "pendiente"
    assert pedido["requester_name"] == "colab"
    # Un solo pedido abierto por persona.
    assert http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "ana-dev"},
                            headers=e.h["colab"]).status_code == 409
    # Quien pide no se responde a sí mismo.
    assert http_client.put(f"{e.pedidos}/{pedido['id']}", json={"status": "concedido"},
                           headers=e.h["colab"]).status_code == 403
    assert [x["id"] for x in http_client.get(e.pedidos, headers=e.h["sup"]).json()] == [pedido["id"]]
    r = http_client.put(f"{e.pedidos}/{pedido['id']}", json={"status": "concedido"}, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["status"] == "concedido" and r.json()["resolved_at"]
    assert http_client.put(f"{e.pedidos}/{pedido['id']}", json={"status": "rechazado"},
                           headers=e.h["dev"]).status_code == 409
    # Respondido, puede volver a pedir.
    assert http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "ana-dev"},
                            headers=e.h["colab"]).status_code == 201
    assert _acciones(db, e.org)[-3:] == ["repository_access.requested", "repository_access.concedido",
                                         "repository_access.requested"]


@pytest.mark.parametrize("usuario", ["", "-ana", "ana--dev", "ana dev", "a" * 40, "ana_dev", "<script>"])
def test_usuarios_de_github_que_no_valen(http_client, e, usuario):
    assert http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": usuario},
                            headers=e.h["colab"]).status_code == 422


def test_cada_uno_ve_los_suyos_y_nadie_ajeno_entra(http_client, db, e):
    http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "colab1"}, headers=e.h["colab"])
    http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "jefe"}, headers=e.h["dev"])
    assert [x["github_user"] for x in http_client.get(e.pedidos, headers=e.h["colab"]).json()] == ["colab1"]
    assert len(http_client.get(e.pedidos, headers=e.h["dev"]).json()) == 2
    # Admin de otra línea y cliente: el proyecto no existe para ellos.
    assert http_client.get(e.pedidos, headers=e.h["sec"]).status_code == 404
    assert http_client.post(f"{e.url}/{e.repo}/access-requests", json={"github_user": "x"},
                            headers=e.h["sec"]).status_code == 404
    assert http_client.get(e.pedidos, headers=e.h["cli"]).status_code == 403
    # Un repositorio de otro proyecto no se pide por este.
    assert http_client.post(f"{e.url}/999999/access-requests", json={"github_user": "x"},
                            headers=e.h["colab"]).status_code == 404
