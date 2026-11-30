"""Líneas de negocio: catálogo, asignación, aislamiento y auditoría."""

from __future__ import annotations

import importlib
from uuid import uuid4

import pytest

from app.core.lineas import CATALOGO
from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from tests.conftest import API

URL = f"{API}/business-lines"


def _org(db):
    o = Organization(name=f"L {uuid4().hex[:8]}", slug=f"l-{uuid4().hex[:8]}")
    db.add(o)
    db.commit()
    return o.id


def _usuario(db, org, rol):
    fila = db.query(Role).filter_by(code=rol.value).first()
    if fila is None:
        fila = Role(code=rol.value, name=rol.value)
        db.add(fila)
        db.flush()
    u = User(organization_id=org, role_id=fila.id, role_code=rol, full_name=rol.value,
             email=f"l-{uuid4().hex[:10]}@ninjasec.local", password_hash="x",
             status=UserStatus.ACTIVE, is_active=True)
    db.add(u)
    db.commit()
    return u


def _h(u):
    return {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': u.role_code.value})}"}


@pytest.fixture
def esc(db, seed_data, http_client):
    org = _org(db)
    s = {r: _usuario(db, org, r) for r in RoleCode}
    h = _h(s[RoleCode.SUPER_ADMIN])
    lineas = {x["code"]: x for x in http_client.post(f"{URL}/catalog", headers=h).json()}
    return org, s, h, lineas


def _audit(db, org, accion):
    return db.query(AuditLog).filter_by(organization_id=org, action=accion).count()


def test_el_catalogo_se_carga_una_vez_y_no_pisa_cambios(db, http_client, esc):
    org, _, h, lineas = esc
    assert len(lineas) == len(CATALOGO) == 17
    assert lineas["cloud"]["is_active"] and not lineas["soc"]["is_active"]
    http_client.patch(f"{URL}/{lineas['cloud']['id']}", json={"name": "Otra"}, headers=h)
    de_nuevo = http_client.post(f"{URL}/catalog", headers=h).json()
    assert len(de_nuevo) == 17 and {x["name"] for x in de_nuevo} >= {"Otra"}
    assert _audit(db, org, "business_line.catalog_loaded") == 1


def test_un_admin_con_tres_lineas(db, http_client, esc):
    org, s, h, ln = esc
    admin = s[RoleCode.ADMIN]
    ids = [ln[c]["id"] for c in ("infra", "cloud", "audit")]
    r = http_client.put(f"{URL}/access/{admin.id}", json={"line_ids": ids + ids[:1]}, headers=h)
    assert r.status_code == 200 and r.json()["line_ids"] == sorted(ids)
    assert {x["code"] for x in http_client.get(f"{URL}/me", headers=_h(admin)).json()} == {"infra", "cloud", "audit"}
    # Cambia el conjunto: quita una y añade otra; repetirlo no audita.
    nuevos = [ln["infra"]["id"], ln["dev"]["id"]]
    for _ in range(2):
        assert http_client.put(f"{URL}/access/{admin.id}", json={"line_ids": nuevos}, headers=h).status_code == 200
    db.expire_all()
    assert {f.line_id for f in db.query(UserLine).filter_by(user_id=admin.id)} == set(nuevos)
    assert _audit(db, org, "user.lines_updated") == 2
    assert http_client.put(f"{URL}/access/{admin.id}", json={"line_ids": []}, headers=h).json()["line_ids"] == []


def test_apagar_una_linea_la_quita_de_todos_sin_perder_la_asignacion(db, http_client, esc):
    org, s, h, ln = esc
    colab, lid = s[RoleCode.COLLABORATOR], ln["cloud"]["id"]
    http_client.put(f"{URL}/access/{colab.id}", json={"line_ids": [lid]}, headers=h)
    http_client.patch(f"{URL}/{lid}", json={"is_active": False}, headers=h)
    assert http_client.get(f"{URL}/me", headers=_h(colab)).json() == []
    http_client.patch(f"{URL}/{lid}", json={"is_active": True}, headers=h)
    assert [x["id"] for x in http_client.get(f"{URL}/me", headers=_h(colab)).json()] == [lid]
    http_client.patch(f"{URL}/{lid}", json={"is_active": True}, headers=h)
    assert _audit(db, org, "business_line.updated") == 2


def test_el_super_admin_las_tiene_todas_y_no_se_le_asignan(http_client, esc):
    _, s, h, ln = esc
    activas = {x["id"] for x in ln.values() if x["is_active"]}
    assert {x["id"] for x in http_client.get(f"{URL}/me", headers=h).json()} == activas
    for rol in (RoleCode.SUPER_ADMIN, RoleCode.CLIENT):
        assert http_client.put(f"{URL}/access/{s[rol].id}", json={"line_ids": []}, headers=h).status_code == 422
    filas = {x["role_code"]: x for x in http_client.get(f"{URL}/access", headers=h).json()}
    assert set(filas) == {"super_admin", "admin", "collaborator"}
    assert filas["super_admin"]["all_lines"] and not filas["admin"]["all_lines"]


def test_crear_una_linea_nueva_y_darla(http_client, esc):
    _, s, h, _ = esc
    r = http_client.post(f"{URL}/", json={"code": "forense", "name": " Ninja Forense ", "family": "sec"}, headers=h)
    assert r.status_code == 201 and r.json()["name"] == "Ninja Forense" and r.json()["is_active"]
    uid = s[RoleCode.ADMIN].id
    assert http_client.put(f"{URL}/access/{uid}", json={"line_ids": [r.json()["id"]]}, headers=h).status_code == 200
    assert http_client.post(f"{URL}/", json={"code": "forense", "name": "Otra"}, headers=h).status_code == 409


@pytest.mark.parametrize("mal", [
    {"code": "Con Espacio", "name": "Xx"}, {"code": "ok-ok", "name": " "},
    {"code": "ok-ok", "name": "Xx", "family": "otra"}, {"code": "ok-ok", "name": "Xx", "organization_id": 1},
])
def test_datos_invalidos(http_client, esc, mal):
    assert http_client.post(f"{URL}/", json=mal, headers=esc[2]).status_code == 422


@pytest.mark.parametrize("mal", [{"name": None}, {"is_active": None}, {"code": "nuevo"}])
def test_edicion_invalida(http_client, esc, mal):
    assert http_client.patch(f"{URL}/{esc[3]['sec']['id']}", json=mal, headers=esc[2]).status_code == 422


def test_solo_el_super_admin_gestiona(http_client, esc):
    _, s, _, ln = esc
    lid, uid = ln["sec"]["id"], s[RoleCode.ADMIN].id
    rutas = [("GET", "/", None), ("POST", "/", {"code": "aa", "name": "Aa"}), ("POST", "/catalog", None),
             ("GET", "/access", None), ("PUT", f"/access/{uid}", {"line_ids": [lid]}),
             ("PATCH", f"/{lid}", {"is_active": False})]
    for metodo, ruta, cuerpo in rutas:
        assert http_client.request(metodo, URL + ruta, json=cuerpo).status_code == 401
        for rol in (RoleCode.ADMIN, RoleCode.COLLABORATOR, RoleCode.CLIENT):
            r = http_client.request(metodo, URL + ruta, json=cuerpo, headers=_h(s[rol]))
            assert r.status_code == 403, (metodo, ruta, rol)
    assert http_client.get(f"{URL}/me").status_code == 401
    assert http_client.get(f"{URL}/me", headers=_h(s[RoleCode.CLIENT])).status_code == 403


def test_otra_organizacion_404(db, http_client, esc):
    org, s, h, ln = esc
    otra = _org(db)
    ajeno = _usuario(db, otra, RoleCode.ADMIN)
    linea = BusinessLine(organization_id=otra, code="sec", name="Ajena")
    db.add(linea)
    db.commit()
    lid = linea.id
    assert http_client.put(f"{URL}/access/{ajeno.id}", json={"line_ids": []}, headers=h).status_code == 404
    r = http_client.put(f"{URL}/access/{s[RoleCode.ADMIN].id}", json={"line_ids": [ln["sec"]["id"], lid]}, headers=h)
    assert r.status_code == 404
    assert http_client.patch(f"{URL}/{lid}", json={"name": "Robada"}, headers=h).status_code == 404
    assert lid not in {x["id"] for x in http_client.get(f"{URL}/", headers=h).json()}
    assert ajeno.id not in {x["user_id"] for x in http_client.get(f"{URL}/access", headers=h).json()}
    db.expire_all()
    assert db.query(UserLine).filter_by(user_id=s[RoleCode.ADMIN].id).count() == 0


def test_tener_lineas_no_impide_borrar_al_usuario(db, http_client, esc):
    _, s, h, ln = esc
    uid = s[RoleCode.COLLABORATOR].id
    http_client.put(f"{URL}/access/{uid}", json={"line_ids": [ln["dev"]["id"]]}, headers=h)
    assert http_client.delete(f"{API}/users/{uid}", headers=h).status_code == 200
    assert db.query(UserLine).filter_by(user_id=uid).count() == 0


def test_la_migracion_lleva_el_mismo_catalogo():
    m = importlib.import_module("app.db.migrations.versions.20261206_01_lineas_de_negocio")
    assert m._CATALOGO == CATALOGO and m.down_revision == "20261205_01"
    for _, nombre, texto, familia, _ in CATALOGO:
        assert len(nombre) <= 80 and len(texto) <= 255 and familia in (None, "sec", "dev")
