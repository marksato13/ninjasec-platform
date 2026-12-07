"""Editar proyectos y clientes desde el panel, y relacionar proyectos entre sí."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.security import create_access_token
from app.db.models.area import Area
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.client import Client
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.product import Product
from app.db.models.project import Project
from app.db.models.project_link import ProjectLink
from app.db.models.project_type import ProjectType
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")


def _escenario(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"R {x}", slug=f"r-{x}")
    db.add(o)
    db.flush()
    h, u = {}, {}
    for rol in RoleCode:
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u[rol] = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name="x", password_hash="x",
                      email=f"r-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE, is_active=True)
        db.add(u[rol])
        db.flush()
        h[rol] = {"Authorization": f"Bearer {create_access_token(u[rol].email, extra={'role': rol.value})}"}
    area = Area(organization_id=o.id, name=f"A{x}", slug=f"a-{x}", is_active=True)
    area2 = Area(organization_id=o.id, name=f"B{x}", slug=f"b-{x}", is_active=False)
    tipo = ProjectType(organization_id=o.id, name=f"T{x}", slug=f"t-{x}")
    serv = Service(organization_id=o.id, title="S", slug=f"s-{x}")
    c = Client(organization_id=o.id, company_name="Cliente")
    db.add_all([area, area2, tipo, serv, c])
    db.flush()
    prod = Product(organization_id=o.id, name=f"P{x}", slug=f"p-{x}")
    db.add(prod)
    db.flush()
    ps = [Project(organization_id=o.id, client_id=c.id, name=f"Proyecto {i}", service_id=serv.id, area_id=area.id,
                  project_type_id=tipo.id) for i in range(3)]
    db.add_all(ps)
    db.commit()
    return SimpleNamespace(org=o.id, h=h, adm=h[RoleCode.ADMIN], u=u, p=[z.id for z in ps], area=area.id, apagada=area2.id,
                           tipo=tipo.id, serv=serv.id, prod=prod.id, c=c.id)


@pytest.fixture
def e(db):
    return _escenario(db)


def _put(c, e, datos, p=None, h=None):
    return c.put(f"{API}/projects/{p or e.p[0]}", json=datos, headers=h or e.adm)


# ---------------------------------------------------------------- editar proyecto


def test_edita_todo_y_solo_lo_enviado(db, http_client, e):
    datos = {"name": "  Nuevo  ", "description": "d", "start_date": "2026-01-01", "end_date": "2026-02-01",
             "budget_label": "S/ 1", "project_type_id": e.tipo, "area_id": e.area, "service_id": e.serv, "product_id": e.prod}
    r = _put(http_client, e, datos).json()
    assert {k: r[k] for k in datos} == {**datos, "name": "Nuevo"}
    assert _put(http_client, e, {"name": "Otro"}).json()["budget_label"] == "S/ 1"
    log = db.query(AuditLog).filter_by(organization_id=e.org, action="project.updated").order_by(AuditLog.id).all()
    assert "budget_label" in log[0].metadata_json and log[1].metadata_json == '{"fields": ["name"]}'


def test_vacio_borra_lo_opcional_y_respeta_lo_obligatorio(http_client, e):
    _put(http_client, e, {"description": "d", "budget_label": "b", "start_date": "2026-01-01"})
    r = _put(http_client, e, {"description": None, "budget_label": None, "start_date": None, "name": None, "area_id": None,
                              "project_type_id": None, "status": None}).json()
    assert r["description"] is r["budget_label"] is r["start_date"] is None
    assert r["name"] == "Proyecto 0" and r["area_id"] == e.area and r["project_type_id"] == e.tipo


def test_sin_cambios_no_audita(db, http_client, e):
    assert _put(http_client, e, {"name": "Proyecto 0", "status": "planning"}).status_code == 200
    assert db.query(AuditLog).filter_by(organization_id=e.org, action="project.updated").count() == 0
    assert _put(http_client, e, {"status": "paused"}).json()["status"] == "paused"
    log = db.query(AuditLog).filter_by(organization_id=e.org, action="project.updated").one()
    assert log.metadata_json == '{"fields": ["status"]}'


def test_necesita_servicio_o_producto(http_client, e):
    assert _put(http_client, e, {"service_id": None}).status_code == 422
    assert _put(http_client, e, {"service_id": None, "product_id": e.prod}).status_code == 200


def test_fechas_y_largos(http_client, e):
    _put(http_client, e, {"start_date": "2026-02-01"})
    assert _put(http_client, e, {"end_date": "2026-01-01"}).status_code == 422
    assert _put(http_client, e, {"end_date": "2026-02-01"}).status_code == 200
    assert _put(http_client, e, {"name": "x" * 160}).status_code == 200
    assert _put(http_client, e, {"name": " "}).json()["name"] == "x" * 160
    for malo in ({"name": "x" * 161}, {"description": "x" * 256}, {"budget_label": "x" * 81}):
        assert _put(http_client, e, malo).status_code == 422, malo


@pytest.mark.parametrize("campo", ["project_type_id", "area_id", "service_id", "product_id"])
def test_no_acepta_lo_de_otra_organizacion(db, http_client, e, campo):
    o = _escenario(db)
    ajeno = {"project_type_id": o.tipo, "area_id": o.area, "service_id": o.serv, "product_id": o.prod}[campo]
    assert _put(http_client, e, {campo: ajeno}).status_code == 404
    assert _put(http_client, e, {campo: 99999999}).status_code == 404


def test_area_apagada_solo_si_ya_la_tenia(db, http_client, e):
    assert _put(http_client, e, {"area_id": e.apagada}).status_code == 404
    db.get(Project, e.p[0]).area_id = e.apagada
    db.commit()
    assert _put(http_client, e, {"area_id": e.apagada, "name": "Sigue"}).status_code == 200


def test_el_cliente_del_proyecto_no_se_cambia_aqui(http_client, e):
    assert _put(http_client, e, {"client_id": None, "name": "Igual"}).json()["client_id"] == e.c


# ----------------------------------------------------------------- editar cliente


def test_edita_cliente(http_client, e):
    u = f"{API}/clients/{e.c}"
    r = http_client.put(u, headers=e.adm, json={"company_name": " Marca ", "legal_name": "Razón S.A.C.", "tax_id": "20123456789"}).json()
    assert (r["company_name"], r["legal_name"], r["tax_id"]) == ("Marca", "Razón S.A.C.", "20123456789")
    r = http_client.put(u, headers=e.adm, json={"company_name": None, "commercial_status": None, "tax_id": "", "legal_name": " "}).json()
    assert r["company_name"] == "Marca" and r["tax_id"] is None and r["legal_name"] is None and r["commercial_status"]
    for malo in ("123", "2012345678a", "201234567890"):
        assert http_client.put(u, headers=e.adm, json={"tax_id": malo}).status_code == 422, malo
    assert http_client.put(u, headers=e.adm, json={"company_name": " "}).status_code == 422


def test_alta_con_datos_legales(http_client, e):
    r = http_client.post(f"{API}/clients/", headers=e.adm, json={
        "organization_id": e.org, "company_name": "Nueva", "legal_name": "R", "tax_id": "20123456789"})
    assert r.status_code == 201 and (r.json()["legal_name"], r.json()["tax_id"]) == ("R", "20123456789")


# ---------------------------------------------------------------------- relaciones


def _rel(c, e, a, b, kind="migration", h=None, **k):
    return c.post(f"{API}/projects/{a}/links", json={"to_project_id": b, "kind": kind, **k}, headers=h or e.adm)


def _ver(c, e, p, h=None):
    return [(x["label"], x["project_id"], x["outgoing"]) for x in c.get(f"{API}/projects/{p}/links", headers=h or e.adm).json()]


@pytest.mark.parametrize(("kind", "ida", "vuelta"), [
    ("migration", "Migración de", "Se migra con"), ("depends_on", "Depende de", "Lo necesita"),
    ("continues", "Continuación de", "Continúa en"), ("part_of", "Parte de", "Incluye"),
    ("maintains", "Mantenimiento de", "Lo mantiene"), ("related", "Relacionado con", "Relacionado con")])
def test_se_lee_en_los_dos_sentidos(http_client, e, kind, ida, vuelta):
    a, b, _ = e.p
    r = _rel(http_client, e, a, b, kind, note=" n ")
    assert r.status_code == 201 and r.json()["label"] == ida and r.json()["note"] == "n" and r.json()["project_name"] == "Proyecto 1"
    assert _ver(http_client, e, a) == [(ida, b, True)]
    assert _ver(http_client, e, b) == [(vuelta, a, False)]


def test_no_se_repite_ni_se_contradice(http_client, e):
    a, b, _ = e.p
    assert _rel(http_client, e, a, b).status_code == 201
    assert _rel(http_client, e, a, b).status_code == 409
    assert _rel(http_client, e, b, a).status_code == 409
    assert _rel(http_client, e, b, a, "depends_on").status_code == 201
    assert _rel(http_client, e, a, a).status_code == 422
    assert _rel(http_client, e, a, b, "otra").status_code == 422


def test_quitar_desde_cualquiera(db, http_client, e):
    a, b, otro = e.p
    n = _rel(http_client, e, a, b).json()["id"]
    assert http_client.delete(f"{API}/projects/{otro}/links/{n}", headers=e.adm).status_code == 404
    assert http_client.delete(f"{API}/projects/{b}/links/{n}", headers=e.adm).status_code == 204
    assert _ver(http_client, e, a) == []
    acciones = {x.action for x in db.query(AuditLog).filter_by(organization_id=e.org)}
    assert {"project.link_created", "project.link_deleted"} <= acciones


def test_otra_organizacion_404(db, http_client, e):
    o = _escenario(db)
    n = _rel(http_client, o, o.p[0], o.p[1]).json()["id"]
    assert _rel(http_client, e, e.p[0], o.p[0]).status_code == 404
    assert _rel(http_client, e, o.p[0], e.p[0]).status_code == 404
    assert http_client.get(f"{API}/projects/{o.p[0]}/links", headers=e.adm).status_code == 404
    assert http_client.delete(f"{API}/projects/{e.p[0]}/links/{n}", headers=e.adm).status_code == 404
    # Aunque una fila cruzara organizaciones, no se enseña.
    db.add(ProjectLink(organization_id=o.org, from_project_id=e.p[0], to_project_id=o.p[0], kind="related"))
    db.add(ProjectLink(organization_id=e.org, from_project_id=e.p[0], to_project_id=o.p[1], kind="related"))
    db.commit()
    assert _ver(http_client, e, e.p[0]) == []


def test_solo_admins(http_client, e):
    for rol in (RoleCode.COLLABORATOR, RoleCode.CLIENT):
        assert http_client.get(f"{API}/projects/{e.p[0]}/links", headers=e.h[rol]).status_code == 403
        assert _rel(http_client, e, e.p[0], e.p[1], h=e.h[rol]).status_code == 403
        assert http_client.delete(f"{API}/projects/{e.p[0]}/links/1", headers=e.h[rol]).status_code == 403


def test_con_lineas_no_ensena_el_proyecto_de_otra(db, http_client, e):
    a, b, _ = e.p
    n = _rel(http_client, e, a, b).json()["id"]
    x = uuid4().hex[:6]
    l1, l2 = (BusinessLine(organization_id=e.org, code=f"{n}{x}", name=n) for n in "ab")
    db.add_all([l1, l2])
    db.flush()
    db.add(UserLine(user_id=e.u[RoleCode.ADMIN].id, line_id=l1.id))
    db.get(Project, a).line_id, db.get(Project, b).line_id = l1.id, l2.id
    db.commit()
    assert _ver(http_client, e, a) == []
    assert http_client.delete(f"{API}/projects/{a}/links/{n}", headers=e.adm).status_code == 404
    assert len(_ver(http_client, e, a, e.h[RoleCode.SUPER_ADMIN])) == 1
    assert _rel(http_client, e, a, b, "related").status_code == 404


def test_el_importe_no_se_filtra_ni_se_borra_al_retirar_la_capacidad(http_client, e):
    assert _put(http_client, e, {"budget_label": "S/ 123"}).status_code == 200
    change = f"{API}/module-access/{e.u[RoleCode.ADMIN].id}/levels"
    super_headers = e.h[RoleCode.SUPER_ADMIN]
    assert http_client.put(change, json={"capabilities": {"projects.view_budget": False}},
                           headers=super_headers).status_code == 200
    assert _put(http_client, e, {"budget_label": None}).status_code == 403
    assert _put(http_client, e, {"description": "Cambio permitido"}).json()["budget_label"] is None
    assert http_client.get(f"{API}/projects/{e.p[0]}", headers=e.adm).json()["budget_label"] is None
    rows = http_client.get(f"{API}/projects/", headers=e.adm).json()
    assert next(row for row in rows if row["id"] == e.p[0])["budget_label"] is None
    assert http_client.put(change, json={"capabilities": {"projects.view_budget": None}},
                           headers=super_headers).status_code == 200
    assert http_client.get(f"{API}/projects/{e.p[0]}", headers=e.adm).json()["budget_label"] == "S/ 123"
