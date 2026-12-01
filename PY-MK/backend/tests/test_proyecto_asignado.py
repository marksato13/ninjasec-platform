"""Quien tiene un proyecto asignado lo ve aunque sea de otra línea."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.client import Client
from app.db.models.enums import ProjectStatus, RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.payment_milestone import PaymentMilestone
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.role import Role
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def e(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"A {x}", slug=f"a-{x}")
    db.add(o)
    db.flush()
    sec, dev = (BusinessLine(organization_id=o.id, code=f"{n}-{x}", name=n, family=n, is_active=True) for n in ("sec", "dev"))
    db.add_all([sec, dev])
    db.flush()
    u, h = {}, {}
    for quien, rol, suyas in (("sup", RoleCode.SUPER_ADMIN, ()), ("sec", RoleCode.ADMIN, (sec,)), ("sec2", RoleCode.ADMIN, (sec,)),
                              ("dev", RoleCode.ADMIN, (dev,)), ("nada", RoleCode.ADMIN, ())):
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u[quien] = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=quien, password_hash="x", is_active=True,
                        email=f"a-{uuid4().hex[:10]}@example.com", status=UserStatus.ACTIVE)
        db.add(u[quien])
        db.flush()
        db.add_all([UserLine(user_id=u[quien].id, line_id=z.id) for z in suyas])
        h[quien] = {"Authorization": f"Bearer {create_access_token(u[quien].email, extra={'role': rol.value})}"}
    c = Client(organization_id=o.id, company_name=f"Cliente {x}")
    db.add(c)
    db.flush()
    suyo, otro, libre = (Project(organization_id=o.id, client_id=c.id, name=n, line_id=dev.id) for n in ("asignado", "otro", "libre"))
    db.add_all([suyo, otro, libre])
    db.flush()
    miembro = ProjectMember(project_id=suyo.id, user_id=u["sec"].id)
    db.add_all([miembro, PaymentMilestone(organization_id=o.id, project_id=otro.id, title="pago", amount=10)])
    db.commit()
    return SimpleNamespace(h=h, u={k: v.id for k, v in u.items()}, cliente=c.id, suyo=suyo.id, otro=otro.id, libre=libre.id,
                           miembro=miembro.id, dev=dev.id)


def _ve(c, e, quien):
    r = c.get(f"{API}/projects/", headers=e.h[quien])
    assert r.status_code == 200, r.text
    return {x["id"] for x in r.json()}


def test_el_asignado_lo_ve_y_lo_edita(http_client, e):
    assert _ve(http_client, e, "sec") == {e.suyo}
    assert _ve(http_client, e, "sec2") == _ve(http_client, e, "nada") == set()
    r = http_client.get(f"{API}/projects/{e.suyo}", headers=e.h["sec"])
    assert r.status_code == 200 and (r.json()["line_id"], r.json()["line_name"], r.json()["line_family"]) == (e.dev, "dev", "dev")
    r = http_client.put(f"{API}/projects/{e.suyo}", json={"description": "cambiada"}, headers=e.h["sec"])
    assert r.status_code == 200 and r.json()["description"] == "cambiada"


def test_no_abre_el_cliente_ni_sus_otros_proyectos(http_client, e):
    assert http_client.get(f"{API}/projects/{e.otro}", headers=e.h["sec"]).status_code == 404
    assert http_client.get(f"{API}/clients/{e.cliente}", headers=e.h["sec"]).status_code == 404
    assert e.cliente not in {x["id"] for x in http_client.get(f"{API}/clients/", headers=e.h["sec"]).json()}


def test_el_de_otra_linea_no_gestiona(http_client, e):
    nuevo = {"project_id": e.suyo, "user_id": e.u["sec2"]}
    assert http_client.post(f"{API}/project-members", json=nuevo, headers=e.h["sec"]).status_code == 403
    assert http_client.delete(f"{API}/project-members/{e.miembro}", headers=e.h["sec"]).status_code == 403
    assert http_client.delete(f"{API}/projects/{e.suyo}", headers=e.h["sec"]).status_code == 403
    assert http_client.put(f"{API}/projects/{e.suyo}/client", json={"client_id": e.cliente}, headers=e.h["sec"]).status_code == 403
    assert http_client.delete(f"{API}/project-members/{e.miembro}", headers=e.h["sec2"]).status_code == 404


def test_asignar_da_acceso_y_quitar_lo_retira(http_client, db, e):
    nuevo = {"project_id": e.otro, "user_id": e.u["sec2"]}
    # Un admin limitado no asigna a quien no ve.
    assert http_client.post(f"{API}/project-members", json=nuevo, headers=e.h["dev"]).status_code == 404
    assert http_client.post(f"{API}/project-members", json=nuevo, headers=e.h["sup"]).status_code == 200
    assert _ve(http_client, e, "sec2") == {e.otro}
    fila = http_client.get(f"{API}/project-members?project_id={e.otro}", headers=e.h["dev"]).json()[0]
    assert http_client.delete(f"{API}/project-members/{fila['id']}", headers=e.h["dev"]).status_code == 204
    assert _ve(http_client, e, "sec2") == set()
    acciones = set(db.scalars(select(AuditLog.action).where(AuditLog.entity_id == str(e.otro)).execution_options(
        todas_las_lineas=True)))
    assert {"project.member_added", "project.member_removed"} <= acciones


def test_un_activo_no_se_queda_sin_equipo(http_client, db, e):
    db.get(Project, e.suyo).status = ProjectStatus.ACTIVE
    db.commit()
    assert http_client.delete(f"{API}/project-members/{e.miembro}", headers=e.h["sup"]).status_code == 409


def test_no_se_borra_con_datos(http_client, e):
    for p in (e.suyo, e.otro):
        r = http_client.delete(f"{API}/projects/{p}", headers=e.h["sup"])
        assert r.status_code == 409, r.text
    assert http_client.delete(f"{API}/projects/{e.libre}", headers=e.h["dev"]).status_code == 200
    assert _ve(http_client, e, "dev") == {e.suyo, e.otro}
