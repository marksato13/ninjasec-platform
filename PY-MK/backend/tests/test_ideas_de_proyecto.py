"""Ideas de proyecto: línea, organización, conversión y auditoría."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models.area import Area
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.client import Client
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_type import ProjectType
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.user import User
from app.db.models.user_module_block import UserModuleBlock
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
URL = f"{API}/project-ideas"


def _org(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"I {x}", slug=f"i-{x}")
    db.add(o)
    db.flush()
    area = Area(organization_id=o.id, name=f"Área {x}", slug=f"a-{x}")
    db.add(area)
    db.flush()
    sec, dev = (BusinessLine(organization_id=o.id, code=f"{n}-{x}", name=n, family=n, is_active=True) for n in ("sec", "dev"))
    tipo = ProjectType(organization_id=o.id, name=f"Tipo {x}", slug=f"t-{x}")
    cliente = Client(organization_id=o.id, company_name="Empresa")
    db.add_all([sec, dev, tipo, cliente])
    db.flush()
    servicio = Service(organization_id=o.id, area_id=area.id, line_id=dev.id, title="Servicio", slug=f"s-{x}", active=True)
    db.add(servicio)
    db.flush()
    h = {}
    for quien, rol, suyas in (("sup", RoleCode.SUPER_ADMIN, ()), ("dev", RoleCode.ADMIN, (dev,)), ("sec", RoleCode.ADMIN, (sec,)),
                              ("nada", RoleCode.ADMIN, ()), ("colab", RoleCode.COLLABORATOR, (dev,)), ("cli", RoleCode.CLIENT, ())):
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=quien, password_hash="x", is_active=True,
                 email=f"i-{uuid4().hex[:10]}@example.com", status=UserStatus.ACTIVE)
        db.add(u)
        db.flush()
        db.add_all([UserLine(user_id=u.id, line_id=z.id) for z in suyas])
        h[quien] = {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': rol.value})}"}
    db.commit()
    return SimpleNamespace(org=o.id, sec=sec.id, dev=dev.id, tipo=tipo.id, servicio=servicio.id, cliente=cliente.id, h=h)


@pytest.fixture
def e(db):
    return _org(db)


def _crear(c, e, quien="dev", **datos):
    return c.post(URL, json={"title": "Portal de reservas", **datos}, headers=e.h[quien])


def _ids(c, e, quien):
    return [x["id"] for x in c.get(URL, headers=e.h[quien]).json()]


def _acciones(db, e):
    return list(db.scalars(select(AuditLog.action).where(AuditLog.organization_id == e.org).order_by(AuditLog.id)
                           .execution_options(todas_las_lineas=True)))


def test_es_de_la_linea_de_quien_la_crea_y_se_edita(http_client, db, e):
    r = _crear(http_client, e, problem="  ", stack="Next.js")
    assert r.status_code == 201, r.text
    i = r.json()
    assert (i["line_id"], i["status"], i["problem"], i["stack"]) == (e.dev, "new", None, "Next.js")
    assert _ids(http_client, e, "dev") == [i["id"]] == _ids(http_client, e, "sup") and _ids(http_client, e, "sec") == []
    datos = {"title": "Otro título", "status": "evaluating", "line_id": e.dev}
    assert http_client.put(f"{URL}/{i['id']}", json=datos, headers=e.h["sec"]).status_code == 404
    r = http_client.put(f"{URL}/{i['id']}", json=datos, headers=e.h["dev"])
    assert r.status_code == 200 and (r.json()["title"], r.json()["stack"]) == ("Otro título", "Next.js"), r.text
    assert http_client.put(f"{URL}/{i['id']}", json={**datos, "line_id": None}, headers=e.h["dev"]).status_code == 422
    assert _acciones(db, e) == ["project_idea.created", "project_idea.updated"]


def test_quien_entra(http_client, e):
    assert http_client.get(URL).status_code == 401
    for quien in ("colab", "cli"):
        assert http_client.get(URL, headers=e.h[quien]).status_code == 403
        assert _crear(http_client, e, quien).status_code == 403
    assert _crear(http_client, e, "nada").status_code == 403
    assert _crear(http_client, e, "dev", line_id=e.sec).status_code == 404
    assert _crear(http_client, e, "sup", line_id=e.sec).json()["line_id"] == e.sec
    assert _crear(http_client, e, "sup", status="convertida").status_code == 422


def test_otra_organizacion_no_existe(http_client, db, e):
    otra = _org(db)
    i = _crear(http_client, e, "sup").json()["id"]
    assert _ids(http_client, otra, "sup") == []
    cuerpo = {"title": "Cambio"}
    assert http_client.put(f"{URL}/{i}", json=cuerpo, headers=otra.h["sup"]).status_code == 404
    assert http_client.delete(f"{URL}/{i}", headers=otra.h["sup"]).status_code == 404
    assert http_client.post(f"{URL}/{i}/convert", json={"project_type_id": otra.tipo}, headers=otra.h["sup"]).status_code == 404
    assert _crear(http_client, e, "sup", service_id=otra.servicio).status_code == 404
    assert _crear(http_client, e, "sup", line_id=otra.dev).status_code == 404
    conv = {"project_type_id": e.tipo, "service_id": e.servicio}
    for mal in ({"project_type_id": otra.tipo}, {"service_id": otra.servicio}, {"client_id": otra.cliente}):
        assert http_client.post(f"{URL}/{i}/convert", json={**conv, **mal}, headers=e.h["sup"]).status_code == 404


def test_se_convierte_una_vez(http_client, db, e):
    i = _crear(http_client, e, problem="x" * 400).json()["id"]
    ruta = f"{URL}/{i}/convert"
    assert http_client.post(ruta, json={"project_type_id": e.tipo}, headers=e.h["dev"]).status_code == 422
    r = http_client.post(ruta, json={"project_type_id": e.tipo, "service_id": e.servicio}, headers=e.h["dev"])
    assert r.status_code == 201, r.text
    p = db.scalar(select(Project).where(Project.id == r.json()["project_id"]).execution_options(todas_las_lineas=True))
    assert (p.organization_id, p.line_id, p.service_id, p.client_id, p.name, len(p.description)) == (
        e.org, e.dev, e.servicio, None, "Portal de reservas", 255)
    assert p.status.value == "planning"
    assert http_client.post(ruta, json={"project_type_id": e.tipo, "service_id": e.servicio}, headers=e.h["dev"]).status_code == 409
    assert http_client.put(f"{URL}/{i}", json={"title": "Otro", "line_id": e.dev}, headers=e.h["dev"]).status_code == 409
    assert http_client.delete(f"{URL}/{i}", headers=e.h["dev"]).status_code == 409
    assert _acciones(db, e) == ["project_idea.created", "project_idea.converted"]


def test_editar_solo_cambia_lo_enviado(http_client, e):
    i = _crear(http_client, e, stack="FastAPI", prompt="Uno").json()["id"]
    http_client.put(f"{URL}/{i}", json={"title": "Nuevo nombre"}, headers=e.h["dev"])
    r = http_client.put(f"{URL}/{i}", json={"prompt": "Dos"}, headers=e.h["dev"]).json()
    assert (r["title"], r["stack"], r["prompt"], r["line_id"]) == ("Nuevo nombre", "FastAPI", "Dos", e.dev)
    assert http_client.put(f"{URL}/{i}", json={"prompt": ""}, headers=e.h["dev"]).json()["prompt"] is None
    for mal in ({"title": None}, {"status": None}):
        assert http_client.put(f"{URL}/{i}", json=mal, headers=e.h["dev"]).status_code == 422


def test_convertir_exige_el_modulo_proyectos(http_client, db, e):
    i = _crear(http_client, e).json()["id"]
    quien = db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == "dev")
                      .execution_options(todas_las_lineas=True))
    db.add(UserModuleBlock(user_id=quien, module="projects"))
    db.commit()
    cuerpo = {"project_type_id": e.tipo, "service_id": e.servicio}
    assert http_client.post(f"{URL}/{i}/convert", json=cuerpo, headers=e.h["dev"]).status_code == 403
    assert http_client.get(URL, headers=e.h["dev"]).json()[0]["project_id"] is None


def test_servicio_sin_area_se_convierte_eligiendo_una(http_client, db, e):
    otra = _org(db)
    s = db.get(Service, e.servicio)
    area, s.area_id = s.area_id, None
    ajena = db.get(Service, otra.servicio).area_id
    db.commit()
    i = _crear(http_client, e, "sup").json()["id"]
    cuerpo = {"project_type_id": e.tipo, "service_id": e.servicio}
    ruta = f"{URL}/{i}/convert"
    assert http_client.post(ruta, json=cuerpo, headers=e.h["sup"]).status_code == 409
    assert http_client.post(ruta, json={**cuerpo, "area_id": ajena}, headers=e.h["sup"]).status_code == 404
    r = http_client.post(ruta, json={**cuerpo, "area_id": area}, headers=e.h["sup"])
    assert r.status_code == 201, r.text
    assert db.get(Project, r.json()["project_id"]).area_id == area


def test_se_borra(http_client, db, e):
    i = _crear(http_client, e).json()["id"]
    assert http_client.delete(f"{URL}/{i}", headers=e.h["sec"]).status_code == 404
    assert http_client.delete(f"{URL}/{i}", headers=e.h["dev"]).status_code == 204
    assert _ids(http_client, e, "sup") == []
    assert _acciones(db, e)[-1] == "project_idea.deleted"
