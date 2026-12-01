"""Unir un usuario con su empresa desde el panel, sin cruzar organizaciones."""

import json
from uuid import uuid4

from sqlalchemy import select

from app.core.security import hash_password
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.role import Role
from app.db.models.user import User
from tests.conftest import API

CLAVE = "clave-de-prueba-123"


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _usuario(db, org_id: int, rol: RoleCode = RoleCode.CLIENT, activo: bool = True) -> User:
    fila = db.query(Role).filter(Role.code == rol.value).first()
    if fila is None:
        fila = Role(code=rol.value, name=rol.value)
        db.add(fila)
        db.flush()
    s = uuid4().hex[:8]
    u = User(
        organization_id=org_id, role_id=fila.id, role_code=rol, full_name=f"Persona {s}",
        email=f"persona-{s}@example.com", password_hash=hash_password(CLAVE),
        status=UserStatus.ACTIVE, is_active=activo,
    )
    db.add(u)
    db.commit()
    return u


def _empresa(db, org_id: int) -> Client:
    c = Client(organization_id=org_id, company_name=f"Empresa {uuid4().hex[:8]}")
    db.add(c)
    db.commit()
    return c


def _otra_org(db) -> Organization:
    s = uuid4().hex[:8]
    o = Organization(name=f"Otra {s}", slug=f"otra-{s}")
    db.add(o)
    db.commit()
    return o


def _login(http_client, u: User) -> str:
    r = http_client.post(f"{API}/auth/login", json={"email": u.email, "password": CLAVE})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _auditoria(db, accion: str, client_id: int) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).where(AuditLog.action == accion, AuditLog.entity_id == str(client_id))))


def test_el_cliente_ve_sus_proyectos_solo_mientras_tiene_acceso(http_client, db, seed_data, admin_token):
    org = seed_data["org"].id
    empresa, ajena, u = _empresa(db, org), _empresa(db, org), _usuario(db, org)
    propio = Project(organization_id=org, client_id=empresa.id, name="Propio")
    otro = Project(organization_id=org, client_id=ajena.id, name="Ajeno")
    db.add_all([propio, otro])
    db.commit()
    propio_id, otro_id = propio.id, otro.id
    token = _login(http_client, u)

    def ve() -> set[int]:
        r = http_client.get(f"{API}/projects/", headers=_auth(token))
        assert r.status_code == 200, r.text
        return {p["id"] for p in r.json()}

    assert ve() == set()
    r = http_client.post(f"{API}/clients/{empresa.id}/access", json={"user_id": u.id, "position_title": "  Gerencia "}, headers=_auth(admin_token))
    assert r.status_code == 201, r.text
    assert r.json()["position_title"] == "Gerencia"
    assert propio_id in ve() and otro_id not in ve()

    # La misma sesión pierde el acceso al instante; la cuenta sigue existiendo.
    assert http_client.delete(f"{API}/clients/{empresa.id}/access/{u.id}", headers=_auth(admin_token)).status_code == 200
    assert ve() == set()
    assert db.get(User, u.id) is not None
    for accion in ("client.access_granted", "client.access_revoked"):
        filas = _auditoria(db, accion, empresa.id)
        assert len(filas) == 1
        assert json.loads(filas[0].metadata_json) == {"user_id": u.id}
        assert filas[0].user_id == seed_data["admin"].id
        assert filas[0].organization_id == org


def test_otra_organizacion_es_404_y_no_cambia_nada(http_client, db, seed_data, admin_token):
    org, otra = seed_data["org"].id, _otra_org(db).id
    mia, suya = _empresa(db, org), _empresa(db, otra)
    mio, suyo = _usuario(db, org), _usuario(db, otra)
    db.add(ClientProfile(client_id=suya.id, user_id=suyo.id))
    db.commit()
    h = _auth(admin_token)
    assert http_client.post(f"{API}/clients/{suya.id}/access", json={"user_id": mio.id}, headers=h).status_code == 404
    assert http_client.post(f"{API}/clients/{mia.id}/access", json={"user_id": suyo.id}, headers=h).status_code == 404
    assert http_client.delete(f"{API}/clients/{suya.id}/access/{suyo.id}", headers=h).status_code == 404
    assert http_client.get(f"{API}/clients/{suya.id}/access/candidates", headers=h).status_code == 404
    assert db.scalar(select(ClientProfile).where(ClientProfile.user_id == mio.id)) is None
    assert db.scalar(select(ClientProfile).where(ClientProfile.user_id == suyo.id)).client_id == suya.id
    for e in (mia, suya):
        assert not _auditoria(db, "client.access_granted", e.id)
        assert not _auditoria(db, "client.access_revoked", e.id)


def test_solo_clientes_activos_y_una_sola_empresa(http_client, db, seed_data, admin_token):
    org = seed_data["org"].id
    a, b, u = _empresa(db, org), _empresa(db, org), _usuario(db, org)
    colaborador, inactivo = _usuario(db, org, RoleCode.COLLABORATOR), _usuario(db, org, activo=False)
    h = _auth(admin_token)

    def dar(empresa: Client, quien: User) -> int:
        return http_client.post(f"{API}/clients/{empresa.id}/access", json={"user_id": quien.id}, headers=h).status_code

    assert dar(a, colaborador) == 422
    assert dar(a, inactivo) == 422
    assert dar(a, u) == 201
    assert dar(a, u) == 409
    assert dar(b, u) == 409
    assert http_client.delete(f"{API}/clients/{b.id}/access/{u.id}", headers=h).status_code == 404
    assert db.scalar(select(ClientProfile).where(ClientProfile.user_id == u.id)).client_id == a.id
    largo = {"user_id": u.id, "position_title": "x" * 121}
    assert http_client.post(f"{API}/clients/{a.id}/access", json=largo, headers=h).status_code == 422


def test_los_candidatos_son_clientes_activos_sin_empresa(http_client, db, seed_data, admin_token):
    org = seed_data["org"].id
    empresa = _empresa(db, org)
    libre, unido, inactivo = _usuario(db, org), _usuario(db, org), _usuario(db, org, activo=False)
    colaborador, ajeno = _usuario(db, org, RoleCode.COLLABORATOR), _usuario(db, _otra_org(db).id)
    db.add(ClientProfile(client_id=empresa.id, user_id=unido.id))
    db.commit()
    r = http_client.get(f"{API}/clients/{empresa.id}/access/candidates", headers=_auth(admin_token))
    assert r.status_code == 200, r.text
    ids = {c["user_id"] for c in r.json()}
    assert libre.id in ids
    assert not ids & {unido.id, inactivo.id, colaborador.id, ajeno.id}
    assert set(r.json()[0]) == {"user_id", "full_name", "email"}


def test_colaborador_cliente_y_anonimo_no_gestionan_accesos(http_client, db, seed_data, collaborator_token):
    org = seed_data["org"].id
    empresa, u = _empresa(db, org), _usuario(db, org)
    for cab, esperado in ((_auth(collaborator_token), {403}), (_auth(_login(http_client, u)), {403}), ({}, {401, 403})):
        assert http_client.get(f"{API}/clients/{empresa.id}/access/candidates", headers=cab).status_code in esperado
        assert http_client.post(f"{API}/clients/{empresa.id}/access", json={"user_id": u.id}, headers=cab).status_code in esperado
        assert http_client.delete(f"{API}/clients/{empresa.id}/access/{u.id}", headers=cab).status_code in esperado
    assert db.scalar(select(ClientProfile).where(ClientProfile.user_id == u.id)) is None
