"""#106: borrar un usuario con datos responde 409 y no toca nada."""

from __future__ import annotations

from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from app.modules.users.routers.router import _tiene_datos
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")


def _usuario(db, org_id, role_id, rol=RoleCode.COLLABORATOR) -> User:
    u = User(organization_id=org_id, role_id=role_id, role_code=rol, full_name="Persona de prueba",
             email=f"borrado-{uuid4().hex[:10]}@ninjasec.local", password_hash="x",
             status=UserStatus.ACTIVE, is_active=True)
    db.add(u)
    db.commit()
    return u


@pytest.fixture
def base(db, seed_data):
    rol = db.query(User).filter_by(email="test-collab@ninjasec.local").one().role_id
    jefe = _usuario(db, seed_data["org"].id, rol, RoleCode.SUPER_ADMIN)
    token = create_access_token(jefe.email, extra={"role": "super_admin"})
    return seed_data["org"].id, rol, {"Authorization": f"Bearer {token}"}


def _borrados(db, uid):
    return db.query(AuditLog).filter_by(action="user.deleted", entity_id=str(uid)).count()


def test_sin_referencias_se_borra_y_se_audita(db, http_client, base):
    org, rol, h = base
    uid = _usuario(db, org, rol).id
    assert http_client.delete(f"{API}/users/{uid}", headers=h).status_code == 200
    db.expire_all()
    assert db.get(User, uid) is None and _borrados(db, uid) == 1


def test_con_un_dato_obligatorio_409(db, http_client, base):
    org, rol, h = base
    u = _usuario(db, org, rol)
    p = Project(organization_id=org, name="P")
    db.add(p)
    db.flush()
    db.add(ProjectMember(project_id=p.id, user_id=u.id))
    db.commit()
    r = http_client.delete(f"{API}/users/{u.id}", headers=h)
    assert r.status_code == 409 and "Desactívalo" in r.text
    db.expire_all()
    assert db.get(User, u.id) is not None and _borrados(db, u.id) == 0
    assert db.query(ProjectMember).filter_by(user_id=u.id).count() == 1


def test_no_se_pierde_quien_hizo_cada_cosa(db, http_client, base):
    org, rol, h = base
    u = _usuario(db, org, rol)
    log = AuditLog(organization_id=org, user_id=u.id, action="x", entity_type="x")
    db.add(log)
    db.commit()
    assert http_client.delete(f"{API}/users/{u.id}", headers=h).status_code == 409
    db.expire_all()
    assert db.get(AuditLog, log.id).user_id == u.id


def test_si_la_base_lo_rechaza_tambien_409(db, http_client, base, monkeypatch):
    org, rol, h = base
    uid = _usuario(db, org, rol).id

    def falla():
        raise IntegrityError("x", {}, Exception())

    with monkeypatch.context() as m:
        m.setattr(db, "commit", falla)
        r = http_client.delete(f"{API}/users/{uid}", headers=h)
    assert r.status_code == 409
    db.expire_all()
    assert db.get(User, uid) is not None and _borrados(db, uid) == 0


def test_otra_organizacion_404(db, http_client, base):
    _, rol, h = base
    o = Organization(name=f"Otra {uuid4().hex[:6]}", slug=f"o-{uuid4().hex[:6]}")
    db.add(o)
    db.flush()
    uid = _usuario(db, o.id, rol).id
    assert http_client.delete(f"{API}/users/{uid}", headers=h).status_code == 404
    db.expire_all()
    assert db.get(User, uid) is not None


def test_un_admin_no_borra(db, http_client, base, admin_token):
    org, rol, _ = base
    uid = _usuario(db, org, rol).id
    assert http_client.delete(f"{API}/users/{uid}", headers={"Authorization": f"Bearer {admin_token}"}).status_code == 403
    assert _tiene_datos(db, uid) is False
