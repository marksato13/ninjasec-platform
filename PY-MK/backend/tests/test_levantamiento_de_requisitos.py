"""Levantamiento de requisitos por versiones: quién escribe, quién ve y quién decide."""

from __future__ import annotations

import json
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.db.models.audit_log import AuditLog
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.requirement_version import RequirementItem, RequirementVersion
from app.db.models.user import User
from tests.conftest import API
from tests.test_catalog_role_access import _client_token
from tests.test_cliente_no_ve_borradores import _auth, _proyecto_del_cliente

URL = f"{API}/requirements"
ITEM = {"kind": "funcional", "title": "Ver la semana", "detail": "Por día", "source_note": "audio 1, 06:10"}


def _cliente(db, http_client, seed_data):
    s = f"req-{uuid4().hex[:6]}"
    token = _client_token(db, http_client, seed_data["org"].id, s)
    return token, _proyecto_del_cliente(db, seed_data["org"].id, s)


def _miembro(db, proyecto):
    u = db.query(User).filter(User.email == "test-collab@ninjasec.local").one()
    db.add(ProjectMember(project_id=proyecto.id, user_id=u.id))
    db.commit()


class Api:
    def __init__(self, c, token):
        self.c, self.h = c, _auth(token)

    def ver(self, pid):
        return self.c.get(f"{URL}/projects/{pid}", headers=self.h)

    def abrir(self, pid):
        return self.c.post(f"{URL}/projects/{pid}/versions", json={}, headers=self.h)

    def item(self, vid, **x):
        return self.c.post(f"{URL}/versions/{vid}/items", json={**ITEM, **x}, headers=self.h)

    def editar(self, iid, **x):
        return self.c.put(f"{URL}/items/{iid}", json=x, headers=self.h)

    def quitar(self, iid):
        return self.c.delete(f"{URL}/items/{iid}", headers=self.h)

    def resumen(self, vid, texto):
        return self.c.put(f"{URL}/versions/{vid}", json={"summary": texto}, headers=self.h)

    def borrar(self, vid):
        return self.c.delete(f"{URL}/versions/{vid}", headers=self.h)

    def enviar(self, vid):
        return self.c.post(f"{URL}/versions/{vid}/send", headers=self.h)

    def decidir(self, vid, decision="aprobado", note=None):
        return self.c.post(f"{URL}/versions/{vid}/decision", json={"decision": decision, "note": note}, headers=self.h)


def _ok(r, codigo=200):
    assert r.status_code == codigo, r.text
    return r.json()


@pytest.fixture
def caso(db, http_client, seed_data, admin_token, collaborator_token):
    token, p = _cliente(db, http_client, seed_data)
    _miembro(db, p)
    return Api(http_client, admin_token), Api(http_client, collaborator_token), Api(http_client, token), p.id


def test_flujo_completo_con_observacion_y_copia(caso, db):
    admin, colab, cliente, pid = caso
    v1 = _ok(colab.abrir(pid), 201)["versions"][0]["id"]
    _ok(colab.item(v1), 201)
    vista = _ok(colab.item(v1, kind="regla", title="Minutos por unidad"), 201)
    assert [i["code"] for i in vista["versions"][0]["items"]] == ["RF-01", "RN-01"]

    # El borrador no existe para el cliente.
    assert _ok(cliente.ver(pid))["versions"] == []
    assert cliente.decidir(v1).status_code == 404

    _ok(admin.enviar(v1))
    r = cliente.ver(pid)
    assert _ok(r)["versions"][0]["status"] == "enviado"
    for interno in ("source_note", "audio 1", "sent_by", "decided_by", "created_by"):
        assert interno not in r.text
    assert r.json()["can_decide"] and not r.json()["can_write"]

    assert cliente.decidir(v1, "observado", " no ").status_code == 422
    r = cliente.decidir(v1, "observado", "Falta el avance diario")
    assert _ok(r)["versions"][0]["status"] == "observado"
    assert "source_note" not in r.text
    assert cliente.decidir(v1).status_code == 409

    v = _ok(admin.abrir(pid), 201)["versions"][0]
    assert (v["number"], v["status"], v["client_note"]) == (2, "borrador", None)
    assert [i["code"] for i in v["items"]] == ["RF-01", "RN-01"]
    assert v["items"][0]["source_note"] == ITEM["source_note"]
    _ok(admin.item(v["id"], title="Registrar avance"), 201)
    _ok(admin.enviar(v["id"]))
    fin = _ok(cliente.decidir(v["id"]))
    assert fin["approved_number"] == 2
    # La versión observada conserva lo que tenía.
    assert [len(x["items"]) for x in fin["versions"]] == [3, 2]

    # Lo aprobado sigue vigente mientras se prepara la siguiente.
    _ok(admin.abrir(pid), 201)
    assert _ok(cliente.ver(pid))["approved_number"] == 2

    acciones = [a for a in db.scalars(select(AuditLog).where(AuditLog.entity_type == "requirement_version"))
                if json.loads(a.metadata_json)["project_id"] == pid]
    nombres = [a.action.split(".")[1] for a in acciones]
    assert nombres == ["created", "item_created", "item_created", "sent", "observado",
                       "created", "item_created", "sent", "aprobado", "created"]
    assert not any("Ver la semana" in a.metadata_json or "avance" in a.metadata_json for a in acciones)


def test_enviada_o_decidida_queda_fija(caso, db):
    admin, colab, cliente, pid = caso
    vid = _ok(admin.abrir(pid), 201)["versions"][0]["id"]
    iid = _ok(admin.item(vid), 201)["versions"][0]["items"][0]["id"]
    _ok(admin.enviar(vid))

    def fija():
        for r in (admin.item(vid), admin.editar(iid, title="Otro"), admin.quitar(iid), admin.enviar(vid),
                  admin.borrar(vid), admin.resumen(vid, "x"), colab.editar(iid, title="Otro")):
            assert r.status_code == 409, r.text

    fija()
    assert admin.abrir(pid).status_code == 409  # una sola abierta
    _ok(cliente.decidir(vid))
    fija()
    db.expire_all()
    assert db.get(RequirementItem, iid).title == ITEM["title"]


def test_cada_rol_hace_solo_lo_suyo(caso):
    admin, colab, cliente, pid = caso
    assert cliente.abrir(pid).status_code == 403
    vid = _ok(admin.abrir(pid), 201)["versions"][0]["id"]
    iid = _ok(admin.item(vid), 201)["versions"][0]["items"][0]["id"]
    # Sobre un borrador el cliente recibe 404: no debe saber que existe.
    for r in (cliente.item(vid), cliente.editar(iid, title="Otro"), cliente.quitar(iid), cliente.enviar(vid),
              cliente.borrar(vid), cliente.resumen(vid, "x")):
        assert r.status_code == 404, r.text
    assert colab.enviar(vid).status_code == 403
    assert colab.borrar(vid).status_code == 403
    assert admin.decidir(vid).status_code == 403
    _ok(admin.enviar(vid))
    for r in (cliente.item(vid), cliente.editar(iid, title="Otro"), cliente.quitar(iid), cliente.enviar(vid),
              cliente.borrar(vid), cliente.resumen(vid, "x"), colab.decidir(vid), admin.decidir(vid)):
        assert r.status_code == 403, r.text


def test_lo_ajeno_es_404(caso, db, http_client, seed_data, collaborator_token):
    admin, colab, _, pid = caso
    vid = _ok(admin.abrir(pid), 201)["versions"][0]["id"]
    iid = _ok(admin.item(vid), 201)["versions"][0]["items"][0]["id"]
    _ok(admin.enviar(vid))
    otro = Api(http_client, _cliente(db, http_client, seed_data)[0])
    # Un proyecto donde el colaborador no es miembro.
    _, ajeno = _cliente(db, http_client, seed_data)
    va = _ok(admin.abrir(ajeno.id), 201)["versions"][0]["id"]
    for r in (otro.ver(pid), otro.decidir(vid), otro.editar(iid, title="Otro"), otro.quitar(iid), otro.abrir(pid),
              colab.ver(ajeno.id), colab.abrir(ajeno.id), colab.item(va), colab.resumen(va, "x"),
              admin.enviar(99999999), admin.quitar(99999999)):
        assert r.status_code == 404, r.text

    s = uuid4().hex[:8]
    org = Organization(name=f"Otra {s}", slug=f"otra-{s}")
    db.add(org)
    db.flush()
    px = Project(organization_id=org.id, name="Ajeno")
    db.add(px)
    db.flush()
    vx = RequirementVersion(organization_id=org.id, project_id=px.id, number=1, status="borrador")
    db.add(vx)
    db.flush()
    ix = RequirementItem(organization_id=org.id, version_id=vx.id, code="RF-01", kind="funcional", title="Ajeno",
                         priority="despues", position=1)
    db.add(ix)
    db.commit()
    ids = px.id, vx.id, ix.id
    for r in (admin.ver(ids[0]), admin.abrir(ids[0]), admin.item(ids[1]), admin.enviar(ids[1]), admin.borrar(ids[1]),
              admin.resumen(ids[1], "x"), admin.editar(ids[2], title="Otro"), admin.quitar(ids[2])):
        assert r.status_code == 404, r.text
    db.expire_all()
    assert db.get(RequirementItem, ids[2]).title == "Ajeno"
    assert http_client.get(f"{URL}/projects/{pid}").status_code in (401, 403)


def test_no_se_envia_vacia_ni_sin_cliente(caso, db, seed_data):
    admin, _, _, pid = caso
    vid = _ok(admin.abrir(pid), 201)["versions"][0]["id"]
    assert admin.enviar(vid).status_code == 409
    interno = Project(organization_id=seed_data["org"].id, name="Interno")
    db.add(interno)
    db.commit()
    vi = _ok(admin.abrir(interno.id), 201)["versions"][0]["id"]
    _ok(admin.item(vi), 201)
    r = admin.enviar(vi)
    assert r.status_code == 409 and "cliente" in r.text


def test_codigos_edicion_y_borrado(caso, db):
    admin, colab, cliente, pid = caso
    vid = _ok(admin.abrir(pid), 201)["versions"][0]["id"]
    iid = _ok(admin.item(vid), 201)["versions"][0]["items"][0]["id"]
    v = _ok(colab.editar(iid, title="Nuevo", source_note=None, priority="despues"))["versions"][0]["items"][0]
    assert (v["title"], v["source_note"], v["priority"], v["detail"]) == ("Nuevo", None, "despues", "Por día")
    for malo in ({"title": None}, {"title": "  "}, {"title": "x" * 201}, {"priority": "otra"}, {"detail": "password=Abcd1234!"}):
        assert admin.editar(iid, **malo).status_code == 422, malo
    assert admin.item(vid, kind="otro").status_code == 422
    _ok(admin.enviar(vid))
    _ok(cliente.decidir(vid, "observado", "Quita este requisito"))
    # Un código usado en una versión enviada no se reutiliza.
    v2 = _ok(admin.abrir(pid), 201)["versions"][0]
    _ok(admin.quitar(v2["items"][0]["id"]))
    assert _ok(admin.item(v2["id"]), 201)["versions"][0]["items"][0]["code"] == "RF-02"
    _ok(admin.borrar(v2["id"]))
    assert db.scalar(select(RequirementItem.id).where(RequirementItem.version_id == v2["id"])) is None


def test_la_base_impide_dos_versiones_abiertas(caso, db, seed_data):
    admin, _, _, pid = caso
    _ok(admin.abrir(pid), 201)
    db.add(RequirementVersion(organization_id=seed_data["org"].id, project_id=pid, number=2, status="enviado"))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()
