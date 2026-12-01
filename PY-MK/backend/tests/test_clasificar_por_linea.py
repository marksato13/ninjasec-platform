"""Clasificar por línea: solo super_admin, solo lo propio, varias líneas solo en clientes."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, ClientLine
from app.db.models.client import Client
from app.db.models.enums import RoleCode, TicketPriority, UserStatus
from app.db.models.lead import Lead
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.support_ticket import SupportTicket
from app.db.models.user import User
from app.db.models.work_order import WorkRequest
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
U = f"{API}/business-lines/classification"
ENTIDADES = ("client", "project", "service", "lead", "request", "ticket")


def _escenario(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"C {x}", slug=f"c-{x}")
    db.add(o)
    db.flush()
    h, ids = {}, {}
    for rol in RoleCode:
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name="x", password_hash="x",
                 email=f"c-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE, is_active=True)
        db.add(u)
        db.flush()
        ids[rol] = u.id
        h[rol] = {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': rol.value})}"}
    lineas = [BusinessLine(organization_id=o.id, code=f"l{i}-{x}", name=f"Línea {i}") for i in range(2)]
    c = Client(organization_id=o.id, company_name="Cliente")
    db.add_all([*lineas, c])
    db.flush()
    filas = {
        "client": c,
        "project": Project(organization_id=o.id, client_id=c.id, name="Proyecto"),
        "service": Service(organization_id=o.id, title="Servicio", slug=f"s-{x}"),
        "lead": Lead(organization_id=o.id, contact_name="Persona", email="a@b.pe"),
        "request": WorkRequest(organization_id=o.id, client_id=c.id, requested_by=ids[RoleCode.CLIENT], title="Solicitud"),
        "ticket": SupportTicket(organization_id=o.id, client_id=c.id, title="Ticket", category="otro", priority=TicketPriority.MEDIUM),
    }
    db.add_all(filas.values())
    db.commit()
    return SimpleNamespace(org=o.id, h=h, sup=h[RoleCode.SUPER_ADMIN], l=[x.id for x in lineas],
                           id={k: v.id for k, v in filas.items()})


@pytest.fixture
def e(db):
    return _escenario(db)


def _put(c, e, entidad, lineas, h=None, id_=None):
    return c.put(f"{U}/{entidad}/{id_ or e.id[entidad]}", json={"line_ids": lineas}, headers=h or e.sup)


def _lista(c, e):
    return {(x["entity"], x["id"]): x["line_ids"] for x in c.get(U, headers=e.sup).json()}


def test_lista_solo_lo_propio_y_lo_pendiente_primero(db, http_client, e):
    _escenario(db)
    assert _lista(http_client, e) == {(k, v): [] for k, v in e.id.items()}
    _put(http_client, e, "client", [e.l[0]])
    filas = http_client.get(U, headers=e.sup).json()
    assert [f["entity"] for f in filas][-1] == "client" and filas[-1]["name"] == "Cliente"


@pytest.mark.parametrize("entidad", ENTIDADES)
def test_clasificar_cambiar_y_quitar(db, http_client, e, entidad):
    for lineas in ([e.l[0]], [e.l[1]], [e.l[1]], []):
        r = _put(http_client, e, entidad, lineas)
        assert r.status_code == 200 and r.json()["line_ids"] == lineas, r.text
        assert _lista(http_client, e)[(entidad, e.id[entidad])] == lineas
    # La repetida no se audita.
    assert db.query(AuditLog).filter_by(organization_id=e.org, action=f"{entidad}.line_updated").count() == 3


def test_varias_lineas_solo_en_clientes(db, http_client, e):
    assert _put(http_client, e, "client", [e.l[1], e.l[0]]).json()["line_ids"] == sorted(e.l)
    assert db.query(ClientLine).filter_by(client_id=e.id["client"]).count() == 2
    # Quitar una y volver a añadirla conserva la otra.
    for lineas in ([e.l[1]], e.l):
        _put(http_client, e, "client", lineas)
        assert _lista(http_client, e)[("client", e.id["client"])] == lineas
    for entidad in ENTIDADES[1:]:
        assert _put(http_client, e, entidad, e.l).status_code == 422


def test_solo_super_admin(http_client, e):
    for rol in (RoleCode.ADMIN, RoleCode.COLLABORATOR, RoleCode.CLIENT):
        assert http_client.get(U, headers=e.h[rol]).status_code == 403
        assert _put(http_client, e, "project", [e.l[0]], h=e.h[rol]).status_code == 403
    assert http_client.get(U).status_code == 401


@pytest.mark.parametrize("entidad", ENTIDADES)
def test_otra_organizacion_404(db, http_client, e, entidad):
    o = _escenario(db)
    assert _put(http_client, e, entidad, [e.l[0]], id_=o.id[entidad]).status_code == 404
    assert _put(http_client, e, entidad, [o.l[0]]).status_code == 404
    assert _lista(http_client, o)[(entidad, o.id[entidad])] == []
    assert _lista(http_client, e)[(entidad, e.id[entidad])] == []


def test_entidad_desconocida(http_client, e):
    assert http_client.put(f"{U}/user/1", json={"line_ids": []}, headers=e.sup).status_code == 422
