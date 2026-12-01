"""Soluciones: juntan proyectos y posibles clientes; solo admins y solo lo propio."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_contact import ClientContact
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.lead import Lead
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.role import Role
from app.db.models.solution import Solution, SolutionLead, SolutionProject
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
U = f"{API}/solutions"
COL, ADM, SUP, CLI = RoleCode.COLLABORATOR, RoleCode.ADMIN, RoleCode.SUPER_ADMIN, RoleCode.CLIENT


def _escenario(db):
    o = Organization(name=f"S {uuid4().hex[:8]}", slug=f"s-{uuid4().hex[:8]}")
    db.add(o)
    db.flush()
    h = {}
    for rol in RoleCode:
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        email = f"s-{uuid4().hex[:10]}@ninjasec.local"
        db.add(User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name="x", password_hash="x", email=email,
                    status=UserStatus.ACTIVE, is_active=True))
        h[rol] = {"Authorization": f"Bearer {create_access_token(email, extra={'role': rol.value})}"}
    cs = [Client(organization_id=o.id, company_name=n) for n in ("Uno", "Dos")]
    db.add_all(cs)
    db.flush()
    ps = [Project(organization_id=o.id, client_id=c, name=n)
          for n, c in (("Web", cs[0].id), ("App", cs[0].id), ("Tienda", cs[1].id), ("Interno", None), ("Otro interno", None))]
    lead = Lead(organization_id=o.id, contact_name="Contacto", company_name="Estudio", email="a@b.pe")
    db.add_all([*ps, lead])
    db.commit()
    return SimpleNamespace(org=o.id, h=h, p=[p.id for p in ps], lead=lead.id)


@pytest.fixture
def e(db):
    return _escenario(db)


def _crear(c, e, nombre="Portafolios para arquitectos", rol=ADM):
    return c.post(U, json={"name": nombre, "description": "Sitios"}, headers=e.h[rol])


def _poner(c, e, sid, projects=(), leads=()):
    return c.put(f"{U}/{sid}/items", json={"project_ids": list(projects), "lead_ids": list(leads)}, headers=e.h[ADM])


def test_crear_relacionar_y_listar(db, http_client, e):
    sid = _crear(http_client, e).json()["id"]
    r = _poner(http_client, e, sid, [e.p[0], e.p[2], e.p[0]], [e.lead])
    assert r.status_code == 200, r.text
    assert [(p["name"], p["client_name"], p["status"]) for p in r.json()["projects"]] == [
        ("Tienda", "Dos", "planning"), ("Web", "Uno", "planning")]
    assert r.json()["prospects"] == [{"id": e.lead, "company_name": "Estudio", "contact_name": "Contacto", "status": "NEW"}]
    assert http_client.get(U, headers=e.h[ADM]).json() == [r.json()]
    # Reemplaza, no suma.
    r = _poner(http_client, e, sid, [e.p[3]])
    assert [p["id"] for p in r.json()["projects"]] == [e.p[3]] and r.json()["prospects"] == []
    assert [a for (a,) in db.query(AuditLog.action).filter_by(organization_id=e.org).order_by(AuditLog.id)] == [
        "solution.created", "solution.items_updated", "solution.items_updated"]


def test_editar_y_nombre_unico_por_organizacion(db, http_client, e):
    a, b = _crear(http_client, e).json(), _crear(http_client, e, "Automatización").json()
    assert _crear(http_client, e).status_code == 409
    r = http_client.put(f"{U}/{b['id']}", json={"name": a["name"]}, headers=e.h[ADM])
    assert r.status_code == 409
    r = http_client.put(f"{U}/{b['id']}", json={"name": "Procesos", "is_active": False}, headers=e.h[ADM])
    assert (r.json()["name"], r.json()["is_active"], r.json()["description"]) == ("Procesos", False, None)
    assert [s["name"] for s in http_client.get(U, headers=e.h[ADM]).json()] == [a["name"], "Procesos"]
    assert _crear(http_client, _escenario(db)).status_code == 201


@pytest.mark.parametrize("malo", [{"name": "  a "}, {"name": "x" * 121}, {"name": "Bien", "organization_id": 1}])
def test_datos_invalidos(http_client, e, malo):
    assert http_client.post(U, json=malo, headers=e.h[ADM]).status_code == 422


def test_posible_cliente_sin_correo_y_se_convierte(db, http_client, e):
    sid = _crear(http_client, e).json()["id"]
    url = f"{U}/{sid}/prospects"
    assert http_client.post(url, json={"contact_name": "Ana"}, headers=e.h[ADM]).status_code == 422
    r = http_client.post(url, json={"contact_name": "Ana", "company_name": "Estudio A", "phone": "999"}, headers=e.h[ADM])
    assert r.status_code == 201 and [x["company_name"] for x in r.json()["prospects"]] == ["Estudio A"]
    lead = db.get(Lead, r.json()["prospects"][0]["id"])
    assert (lead.organization_id, lead.email, lead.source, lead.interest_area) == (
        e.org, "", "equipo", "Portafolios para arquitectos")
    assert lead.id in [x["id"] for x in http_client.get(f"{API}/leads/", headers=e.h[ADM]).json()]
    r = http_client.post(f"{API}/leads/{lead.id}/convert", headers=e.h[ADM])
    assert r.status_code == 201
    assert db.query(ClientContact).filter_by(client_id=r.json()["client_id"]).one().email is None
    r = http_client.post(url, json={"contact_name": "Beto", "email": "b@estudio.pe"}, headers=e.h[ADM])
    assert {x["contact_name"]: x["status"] for x in r.json()["prospects"]} == {"Ana": "CLOSED_WON", "Beto": "NEW"}


def test_relacionados(db, http_client, e):
    a, b = (_crear(http_client, e, n).json()["id"] for n in ("Alfa", "Beta"))
    _poner(http_client, e, a, [e.p[0], e.p[2]], [e.lead])
    _poner(http_client, e, b, [e.p[2]])
    r = http_client.get(f"{U}/related/{e.p[0]}", headers=e.h[ADM]).json()
    assert [p["name"] for p in r["same_client"]] == ["App"]
    assert [(s["name"], [p["name"] for p in s["projects"]]) for s in r["by_solution"]] == [("Alfa", ["Tienda"])]
    # Sin cliente: los demás proyectos sin cliente no son «la misma empresa».
    r = http_client.get(f"{U}/related/{e.p[3]}", headers=e.h[ADM]).json()
    assert r == {"same_client": [], "by_solution": []}


def test_solo_admins(http_client, e):
    sid = _crear(http_client, e, rol=SUP).json()["id"]
    for m, ruta, cuerpo in (("GET", "", None), ("POST", "", {"name": "Otra"}), ("PUT", f"/{sid}", {"name": "Otra"}),
                            ("PUT", f"/{sid}/items", {"project_ids": [], "lead_ids": []}),
                            ("POST", f"/{sid}/prospects", {"contact_name": "Ana", "phone": "9"}),
                            ("GET", f"/related/{e.p[0]}", None)):
        for rol in (COL, CLI):
            assert http_client.request(m, U + ruta, json=cuerpo, headers=e.h[rol]).status_code == 403, (m, ruta, rol)
        assert http_client.request(m, U + ruta, json=cuerpo).status_code == 401


def test_otra_organizacion_404(db, http_client, e):
    o = _escenario(db)
    ajena, propia = _crear(http_client, o).json()["id"], _crear(http_client, e).json()["id"]
    for m, ruta, cuerpo in (("PUT", f"/{ajena}", {"name": "Otra"}), ("PUT", f"/{ajena}/items", {"project_ids": [], "lead_ids": []}),
                            ("POST", f"/{ajena}/prospects", {"contact_name": "Ana", "phone": "9"}),
                            ("GET", f"/related/{o.p[0]}", None),
                            ("PUT", f"/{propia}/items", {"project_ids": [o.p[0]], "lead_ids": []}),
                            ("PUT", f"/{propia}/items", {"project_ids": [], "lead_ids": [o.lead]})):
        assert http_client.request(m, U + ruta, json=cuerpo, headers=e.h[SUP]).status_code == 404, ruta
    assert [s["id"] for s in http_client.get(U, headers=e.h[SUP]).json()] == [propia]
    # Aunque hubiera filas cruzadas, no salen.
    db.add_all([SolutionProject(solution_id=propia, project_id=o.p[0]), SolutionLead(solution_id=propia, lead_id=o.lead),
                SolutionProject(solution_id=ajena, project_id=e.p[0])])
    db.commit()
    s = http_client.get(U, headers=e.h[SUP]).json()[0]
    assert s["projects"] == [] and s["prospects"] == []
    assert http_client.get(f"{U}/related/{e.p[0]}", headers=e.h[SUP]).json()["by_solution"] == []
    assert db.query(Solution).filter_by(organization_id=o.org).one().name == "Portafolios para arquitectos"
