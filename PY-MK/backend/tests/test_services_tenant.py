"""Servicios del catalogo: la organizacion sale de la sesion y queda auditoria."""

from __future__ import annotations

import pytest

from app.core.security import create_access_token, hash_password
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.service import Service
from app.db.models.user import User
from app.modules.services.schemas.service import ServiceCreate

API = "/api/v1"


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def otra_org(db):
    org = db.query(Organization).filter_by(slug="tenant-servicios-ajeno").first()
    if org is None:
        org = Organization(name="Tenant servicios ajeno", slug="tenant-servicios-ajeno")
        db.add(org)
        db.commit()
    return org


@pytest.fixture
def super_admin(db, seed_data):
    email = "super-servicios@ninjasec.local"
    user = db.query(User).filter_by(email=email).first()
    if user is None:
        role = db.query(Role).filter_by(code=RoleCode.SUPER_ADMIN.value).first()
        if role is None:
            role = Role(code=RoleCode.SUPER_ADMIN.value, name="Super admin")
            db.add(role)
            db.flush()
        user = User(
            organization_id=seed_data["org"].id, role_id=role.id,
            full_name="Super servicios", email=email,
            password_hash=hash_password("unused"), role_code=RoleCode.SUPER_ADMIN,
            status=UserStatus.ACTIVE, is_active=True,
        )
        db.add(user)
        db.commit()
    return user


def _servicio(db, org_id: int, slug: str) -> int:
    servicio = Service(organization_id=org_id, title="Servicio de prueba", slug=slug)
    db.add(servicio)
    db.commit()
    return servicio.id


def _auditoria(db, accion: str, service_id: int) -> list[AuditLog]:
    return (
        db.query(AuditLog)
        .filter_by(action=accion, entity_type="services", entity_id=str(service_id))
        .all()
    )


def test_el_esquema_de_alta_no_lleva_organizacion():
    assert "organization_id" not in ServiceCreate.model_fields


@pytest.mark.parametrize("con_org_ajena", [False, True])
def test_el_alta_queda_en_la_organizacion_de_la_sesion(
    db, http_client, admin_token, seed_data, otra_org, con_org_ajena
):
    cuerpo = {"title": "Alta tenant", "slug": f"alta-tenant-{con_org_ajena}".lower()}
    if con_org_ajena:
        cuerpo["organization_id"] = otra_org.id
    r = http_client.post(f"{API}/services/", json=cuerpo, headers=_auth(admin_token))
    assert r.status_code == 201, r.text
    service_id = r.json()["id"]
    assert db.get(Service, service_id).organization_id == seed_data["org"].id

    filas = _auditoria(db, "service.created", service_id)
    assert len(filas) == 1
    assert filas[0].organization_id == seed_data["org"].id
    assert filas[0].user_id == seed_data["admin"].id


def test_el_alta_rechazada_no_deja_auditoria(db, http_client, collaborator_token):
    antes = db.query(AuditLog).filter_by(action="service.created").count()
    r = http_client.post(
        f"{API}/services/",
        json={"title": "No permitido", "slug": "alta-no-permitida"},
        headers=_auth(collaborator_token),
    )
    assert r.status_code == 403
    assert db.query(AuditLog).filter_by(action="service.created").count() == antes


def test_el_borrado_queda_auditado(db, http_client, super_admin):
    service_id = _servicio(db, super_admin.organization_id, "borrado-auditado")
    r = http_client.delete(
        f"{API}/services/{service_id}", headers=_auth(create_access_token(super_admin.email))
    )
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.get(Service, service_id) is None
    filas = _auditoria(db, "service.deleted", service_id)
    assert len(filas) == 1
    assert filas[0].organization_id == super_admin.organization_id
    assert filas[0].user_id == super_admin.id


def test_borrar_un_servicio_ajeno_es_404_y_no_deja_rastro(db, http_client, super_admin, otra_org):
    service_id = _servicio(db, otra_org.id, "servicio-ajeno")
    # Se cuenta en total y no por id: SQLite reutiliza el id de un servicio borrado.
    antes = db.query(AuditLog).filter_by(action="service.deleted").count()
    r = http_client.delete(
        f"{API}/services/{service_id}", headers=_auth(create_access_token(super_admin.email))
    )
    assert r.status_code == 404
    db.expire_all()
    assert db.get(Service, service_id) is not None
    assert db.query(AuditLog).filter_by(action="service.deleted").count() == antes
