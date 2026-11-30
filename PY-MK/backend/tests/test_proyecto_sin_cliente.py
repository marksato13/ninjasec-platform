"""Un proyecto puede nacer sin cliente y recibirlo después, una sola vez."""

import json
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import hash_password
from app.db.models.area import Area
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_type import ProjectType
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.user import User
from tests.conftest import API

CLAVE = "clave-de-prueba-123"


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _cliente(db, org_id: int) -> Client:
    c = Client(organization_id=org_id, company_name=f"Empresa {uuid4().hex[:8]}")
    db.add(c)
    db.commit()
    return c


def _sesion_de_cliente(db, http_client, org_id: int, cliente: Client) -> dict:
    rol = db.query(Role).filter(Role.code == RoleCode.CLIENT.value).first()
    if rol is None:
        rol = Role(code=RoleCode.CLIENT.value, name="Cliente")
        db.add(rol)
        db.flush()
    s = uuid4().hex[:8]
    u = User(
        organization_id=org_id, role_id=rol.id, role_code=RoleCode.CLIENT, full_name=f"Persona {s}",
        email=f"persona-{s}@example.com", password_hash=hash_password(CLAVE),
        status=UserStatus.ACTIVE, is_active=True,
    )
    db.add(u)
    db.flush()
    db.add(ClientProfile(client_id=cliente.id, user_id=u.id))
    db.commit()
    r = http_client.post(f"{API}/auth/login", json={"email": u.email, "password": CLAVE})
    assert r.status_code == 200, r.text
    return _auth(r.json()["access_token"])


@pytest.fixture
def base(db, seed_data):
    org = seed_data["org"].id
    s = uuid4().hex[:8]
    area = Area(organization_id=org, name=f"Dev {s}", slug=f"dev-{s}")
    tipo = ProjectType(organization_id=org, name=f"Tipo {s}", slug=f"tipo-{s}")
    db.add_all([area, tipo])
    db.flush()
    servicio = Service(organization_id=org, area_id=area.id, project_type_id=tipo.id, title=f"Serv {s}", slug=f"serv-{s}")
    db.add(servicio)
    db.commit()
    return {"organization_id": org, "project_type_id": tipo.id, "service_id": servicio.id, "name": f"Proyecto {s}"}


def _ajena(db) -> int:
    s = uuid4().hex[:8]
    o = Organization(name=f"Otra {s}", slug=f"otra-{s}")
    db.add(o)
    db.commit()
    return o.id


def _asignar(http_client, cab, project_id: int, client_id: int):
    return http_client.put(f"{API}/projects/{project_id}/client", json={"client_id": client_id}, headers=cab)


def _auditoria(db, accion: str, project_id: int) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(
        AuditLog.action == accion, AuditLog.entity_type == "projects", AuditLog.entity_id == str(project_id))))


def test_nace_sin_cliente_y_el_portal_lo_ve_solo_al_asignarlo(http_client, db, seed_data, admin_token, base):
    org = base["organization_id"]
    suyo, otro = _cliente(db, org), _cliente(db, org)
    cab_suyo = _sesion_de_cliente(db, http_client, org, suyo)
    cab_otro = _sesion_de_cliente(db, http_client, org, otro)
    r = http_client.post(f"{API}/projects/", json=base, headers=_auth(admin_token))
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert r.json()["client_id"] is None

    def ve(cab: dict) -> bool:
        ids = {p["id"] for p in http_client.get(f"{API}/projects/", headers=cab).json()}
        uno = http_client.get(f"{API}/projects/{pid}", headers=cab).status_code
        assert (pid in ids) == (uno == 200)
        assert uno in (200, 404)
        return uno == 200

    assert not ve(cab_suyo) and not ve(cab_otro)
    assert _asignar(http_client, _auth(admin_token), pid, suyo.id).json()["client_id"] == suyo.id
    assert ve(cab_suyo) and not ve(cab_otro)

    for accion, cliente in (("project.created", None), ("project.client_assigned", suyo.id)):
        filas = _auditoria(db, accion, pid)
        assert len(filas) == 1
        assert json.loads(filas[0].metadata_json) == {"client_id": cliente}
        assert (filas[0].organization_id, filas[0].user_id) == (org, seed_data["admin"].id)


def test_el_cliente_no_se_puede_cambiar(http_client, db, admin_token, base):
    a, b = _cliente(db, base["organization_id"]), _cliente(db, base["organization_id"])
    h = _auth(admin_token)
    pid = http_client.post(f"{API}/projects/", json={**base, "client_id": a.id}, headers=h).json()["id"]
    assert _asignar(http_client, h, pid, b.id).status_code == 409
    assert _asignar(http_client, h, pid, a.id).status_code == 409
    r = http_client.put(f"{API}/projects/{pid}", json={"name": "Otro nombre", "client_id": b.id}, headers=h)
    assert r.status_code in (200, 422)
    db.expire_all()
    assert db.get(Project, pid).client_id == a.id
    assert not _auditoria(db, "project.client_assigned", pid)


def test_otra_organizacion_es_404_y_no_cambia_nada(http_client, db, admin_token, base):
    h, otra = _auth(admin_token), _ajena(db)
    mio, suyo = _cliente(db, base["organization_id"]), _cliente(db, otra)
    proyecto_ajeno = Project(organization_id=otra, name="Ajeno")
    db.add(proyecto_ajeno)
    db.commit()
    ajeno_id = proyecto_ajeno.id
    pid = http_client.post(f"{API}/projects/", json=base, headers=h).json()["id"]
    assert _asignar(http_client, h, pid, suyo.id).status_code == 404
    assert _asignar(http_client, h, ajeno_id, mio.id).status_code == 404
    assert _asignar(http_client, h, pid, 99999999).status_code == 404
    assert http_client.post(f"{API}/projects/", json={**base, "client_id": suyo.id}, headers=h).status_code == 404
    db.expire_all()
    assert db.get(Project, pid).client_id is None
    assert db.get(Project, ajeno_id).client_id is None
    assert not _auditoria(db, "project.client_assigned", pid)
    assert not _auditoria(db, "project.client_assigned", ajeno_id)


def test_solo_administracion_asigna(http_client, db, admin_token, collaborator_token, base):
    c = _cliente(db, base["organization_id"])
    pid = http_client.post(f"{API}/projects/", json=base, headers=_auth(admin_token)).json()["id"]
    cab_cliente = _sesion_de_cliente(db, http_client, base["organization_id"], c)
    for cab, esperado in ((_auth(collaborator_token), {403}), (cab_cliente, {403}), ({}, {401, 403})):
        assert _asignar(http_client, cab, pid, c.id).status_code in esperado
    db.expire_all()
    assert db.get(Project, pid).client_id is None
