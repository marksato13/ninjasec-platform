"""Las pantallas de cada admin siguen a sus líneas."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.modulos import FAMILIAS, MODULOS, modulo_de
from app.core.security import create_access_token
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from app.main import app
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
SEC = {f"/dashboard/{x}" for x in ("risks", "vulnerabilities", "devices", "catalog-devices", "netdoctor", "architecture", "sgsi", "compliance", "audits", "security-reviews",
                                   "integrations", "hardening", "soc-report")}
DEV = {f"/dashboard/{x}" for x in ("panel-dev", "sistemas", "despliegues", "ninja-dev")}


@pytest.fixture
def e(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"L {x}", slug=f"l-{x}")
    db.add(o)
    db.flush()
    lineas = {n: BusinessLine(organization_id=o.id, code=f"{n}-{x}", name=n, family=f, is_active=act) for n, f, act in (
        ("sec", "sec", True), ("infra", "sec", True), ("dev", "dev", True), ("comun", None, True), ("off", "sec", False))}
    db.add_all(lineas.values())
    db.flush()
    u, h = {}, {}
    for quien, rol, suyas in (
        ("sup", RoleCode.SUPER_ADMIN, ()), ("sec", RoleCode.ADMIN, ("sec",)), ("dev", RoleCode.ADMIN, ("dev", "off")),
        ("mixto", RoleCode.ADMIN, ("infra", "dev")), ("comun", RoleCode.ADMIN, ("comun",)), ("nada", RoleCode.ADMIN, ()),
        ("todo", RoleCode.ADMIN, ("sec", "infra", "dev", "comun")), ("colab", RoleCode.COLLABORATOR, ("dev",)),
    ):
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u[quien] = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=quien, password_hash="x", is_active=True,
                        email=f"l-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE)
        db.add(u[quien])
        db.flush()
        db.add_all([UserLine(user_id=u[quien].id, line_id=lineas[n].id) for n in suyas])
        h[quien] = {"Authorization": f"Bearer {create_access_token(u[quien].email, extra={'role': rol.value})}"}
    db.commit()
    return SimpleNamespace(u={k: v.id for k, v in u.items()}, h=h, lineas={k: v.id for k, v in lineas.items()})


def _menu(c, e, quien):
    r = c.get(f"{API}/navigation/me", headers=e.h[quien])
    assert r.status_code == 200
    return r.json()


def test_las_familias_de_los_modulos():
    assert {m.familia for m in MODULOS} == FAMILIAS | {None}
    for familia, menus in (("sec", SEC), ("dev", DEV - {"/dashboard/panel-dev", "/dashboard/ninja-dev"})):
        assert {x for m in MODULOS if m.familia == familia for x in m.menus} == menus


@pytest.mark.parametrize(("quien", "familias", "fuera"), [
    ("sup", ["dev", "sec"], set()), ("todo", ["dev", "sec"], set()), ("mixto", ["dev", "sec"], set()),
    ("comun", ["dev", "sec"], set()), ("colab", ["dev", "sec"], set()),
    ("sec", ["sec"], DEV), ("dev", ["dev"], SEC), ("nada", [], SEC | DEV)])
def test_menu(http_client, e, quien, familias, fuera):
    m = _menu(http_client, e, quien)
    assert m["families"] == familias and set(m["blocked"]) == fuera
    assert not fuera & set(m["staff"])
    assert m["lines"] == {
        path: "sec" if path in SEC else "dev" if path in DEV else "comun"
        for path in m["staff"]
    }
    assert "/dashboard/projects" in m["staff"] and "/dashboard/support-tickets" in m["staff"]


def test_al_cambiar_la_linea_cambia_el_menu(http_client, e):
    r = http_client.put(f"{API}/business-lines/access/{e.u['dev']}", headers=e.h["sup"],
                        json={"line_ids": [e.lineas["dev"], e.lineas["sec"]]})
    assert r.status_code == 200, r.text
    assert _menu(http_client, e, "dev")["blocked"] == []


def _rutas():
    from fastapi.openapi.utils import get_openapi
    for ruta, metodos in get_openapi(title="x", version="1", routes=app.routes)["paths"].items():
        real = ruta
        while "{" in real:
            real = real[:real.index("{")] + "1" + real[real.index("}") + 1:]
        for metodo, op in metodos.items():
            if op.get("security"):
                yield metodo.upper(), real


@pytest.mark.parametrize(("quien", "ajena"), [("dev", "sec"), ("sec", "dev")])
def test_no_escribe_en_lo_de_otra_familia(http_client, e, quien, ajena):
    codigos = {m.code for m in MODULOS if m.familia == ajena}
    n = 0
    for metodo, ruta in _rutas():
        if metodo == "GET" or modulo_de(metodo, ruta) not in codigos:
            continue
        r = http_client.request(metodo, ruta, json={}, headers=e.h[quien])
        assert r.status_code == 403 and "módulo" in r.text, (metodo, ruta, r.status_code)
        n += 1
    assert n >= 3


def test_si_escribe_en_lo_suyo_y_en_lo_comun(http_client, e):
    for quien, ruta in (("sec", "risks/"), ("dev", "client-systems"), ("dev", "clients/"), ("sec", "projects/"), ("colab", "risks/"),
                        ("todo", "risks/"), ("sup", "client-systems"), ("mixto", "risks/")):
        r = http_client.post(f"{API}/{ruta}", json={}, headers=e.h[quien])
        assert "módulo" not in r.text, (quien, ruta, r.text[:100])


def test_leer_no_da_error_de_modulo(http_client, e):
    for ruta in ("security-reviews/", "devices/", "integrations/"):
        assert http_client.get(f"{API}/{ruta}", headers=e.h["dev"]).json() == []
    assert http_client.get(f"{API}/client-systems", headers=e.h["sec"]).status_code == 200


def test_se_suma_a_lo_que_apaga_el_super_admin(http_client, e):
    r = http_client.put(f"{API}/module-access/{e.u['dev']}", json={"blocked": ["leads"]}, headers=e.h["sup"])
    assert r.json()["blocked"] == ["leads"]
    assert set(r.json()["by_line"]) == {m.code for m in MODULOS if m.familia == "sec"}
    menu = _menu(http_client, e, "dev")
    assert set(menu["blocked"]) == SEC | {"/dashboard/leads"}
    assert "/dashboard/leads" not in menu["lines"]


def test_la_pantalla_dice_que_no_es_de_sus_lineas(http_client, e):
    por = {x["full_name"]: x["by_line"] for x in http_client.get(f"{API}/module-access", headers=e.h["sup"]).json()["users"]}
    assert por["todo"] == por["mixto"] == por["colab"] == []
    assert por["sec"] == ["deployments", "systems"]
    assert len(por["nada"]) == len([m for m in MODULOS if m.familia])


def test_clasificacion_completa_por_ruta():
    from app.core.navegacion import OPCIONES

    for family, paths in (("sec", SEC), ("dev", DEV)):
        assert {item.clave for item in OPCIONES if item.linea == family} == paths
    assert all(item.linea == "comun" for item in OPCIONES if item.clave not in SEC | DEV)
    assert all(item.linea == "comun" for item in OPCIONES if item.superficie != "staff")
    for module in MODULOS:
        for path in module.menus:
            item = next(option for option in OPCIONES if option.clave == path)
            assert item.linea == (module.familia or "comun"), path


def test_cliente_recibe_solo_las_lineas_del_portal(db, http_client, seed_data):
    from tests.test_modulos_por_persona import CL, _escenario

    customer = _escenario(db)
    response = http_client.get(f"{API}/navigation/me", headers=customer.h[CL])
    assert response.status_code == 200
    menu = response.json()
    assert menu["staff"] is None and menu["portal"]
    assert menu["lines"] == {path: "comun" for path in menu["portal"]}
