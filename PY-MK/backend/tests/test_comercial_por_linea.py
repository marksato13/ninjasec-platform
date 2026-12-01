"""Lo comercial que crea un admin desde el panel es de su línea."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.lead import Lead
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")


@pytest.fixture
def e(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"C {x}", slug=f"c-{x}")
    db.add(o)
    db.flush()
    sec, dev = (BusinessLine(organization_id=o.id, code=f"{n}-{x}", name=n, family=n, is_active=True) for n in ("sec", "dev"))
    db.add_all([sec, dev])
    db.flush()
    h = {}
    for quien, rol, suyas in (("sup", RoleCode.SUPER_ADMIN, ()), ("dev", RoleCode.ADMIN, (dev,)), ("sec", RoleCode.ADMIN, (sec,)),
                              ("nada", RoleCode.ADMIN, ()), ("colab", RoleCode.COLLABORATOR, (dev,))):
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=quien, password_hash="x", is_active=True,
                 email=f"c-{uuid4().hex[:10]}@example.com", status=UserStatus.ACTIVE)
        db.add(u)
        db.flush()
        db.add_all([UserLine(user_id=u.id, line_id=z.id) for z in suyas])
        h[quien] = {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': rol.value})}"}
    db.commit()
    return SimpleNamespace(org=o.id, dev=dev.id, h=h)


def _crear(c, cabecera):
    return c.post(f"{API}/leads/", json={"contact_name": "Posible", "email": f"l{uuid4().hex[:8]}@example.com"}, headers=cabecera)


def _ve(c, e, quien):
    return {x["id"]: x["line_id"] for x in c.get(f"{API}/leads/", headers=e.h[quien]).json()}


def _fila(db, i):
    return db.scalar(select(Lead).where(Lead.id == i).execution_options(todas_las_lineas=True))


def test_el_del_admin_es_de_su_linea(http_client, db, e):
    r = _crear(http_client, e.h["dev"])
    assert r.status_code == 201 and r.json()["line_id"] == e.dev, r.text
    i = r.json()["id"]
    assert _fila(db, i).organization_id == e.org
    assert _ve(http_client, e, "dev") == {i: e.dev}
    assert _ve(http_client, e, "sec") == {}
    assert _ve(http_client, e, "sup") == {i: e.dev}


def test_el_del_super_admin_queda_sin_linea(http_client, db, e):
    r = _crear(http_client, e.h["sup"])
    assert r.status_code == 201 and r.json()["line_id"] is None
    assert _fila(db, r.json()["id"]).organization_id == e.org


def test_sin_lineas_no_crea(http_client, e):
    assert _crear(http_client, e.h["nada"]).status_code == 403


@pytest.mark.parametrize("cabecera", ["colab", None, "invalida"])
def test_los_demas_cuentan_como_visitantes(http_client, db, e, cabecera):
    h = {"Authorization": "Bearer no-vale"} if cabecera == "invalida" else e.h.get(cabecera)
    r = _crear(http_client, h)
    assert r.status_code == 201, r.text
    assert r.json()["line_id"] is None
    assert _fila(db, r.json()["id"]).organization_id != e.org


def test_la_solicitud_trae_su_linea(http_client, e):
    c = http_client.post(f"{API}/clients/", json={"organization_id": e.org, "company_name": f"Empresa {uuid4().hex[:6]}"}, headers=e.h["dev"])
    assert c.status_code in (200, 201), c.text
    r = http_client.post(f"{API}/work-requests", json={"client_id": c.json()["id"], "title": "Revisar el equipo", "priority": "medium"},
                         headers=e.h["dev"])
    assert r.status_code == 201 and r.json()["line_id"] == e.dev, r.text
    lista = http_client.get(f"{API}/work-requests", headers=e.h["dev"]).json()
    assert [(x["id"], x["line_id"]) for x in lista] == [(r.json()["id"], e.dev)]
    assert http_client.get(f"{API}/work-requests", headers=e.h["sec"]).json() == []


def test_la_solicitud_de_servicio_trae_la_linea_solo_para_el_equipo(http_client, db, e):
    s = Service(organization_id=e.org, line_id=e.dev, title="Servicio", slug=f"s-{uuid4().hex[:8]}", active=True, is_public=True)
    db.add(s)
    db.commit()
    r = http_client.post(f"{API}/services/requests", json={"service_id": s.id, "requester_name": "Visita", "requester_email": "visita@example.com"})
    assert r.status_code == 201 and r.json()["line_id"] is None, r.text
    i = r.json()["id"]
    assert [(x["id"], x["line_id"]) for x in http_client.get(f"{API}/services/requests", headers=e.h["dev"]).json()] == [(i, e.dev)]
    assert http_client.get(f"{API}/services/requests", headers=e.h["sec"]).json() == []
    r = http_client.patch(f"{API}/services/requests/{i}", json={"status": "REVIEW"}, headers=e.h["dev"])
    assert r.status_code == 200 and r.json()["line_id"] == e.dev, r.text
