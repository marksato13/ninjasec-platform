"""Utilidades de las pruebas de órdenes de trabajo."""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

from app.core.security import hash_password
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_profile import ClientProfile
from app.db.models.client_site import ClientSite
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from app.db.models.work_order import Quote, WorkEvent, WorkOrder, WorkRequest
from app.modules.work_orders.services.work_order_service import hoy
from tests.conftest import API


CLAVE = "prueba-ordenes-123"


def usuario(db, http_client, org_id, rol: RoleCode, client_id=None, activo=True):
    role = db.query(Role).filter(Role.code == rol.value).first()
    if role is None:
        role = Role(code=rol.value, name=rol.value)
        db.add(role)
        db.flush()
    u = User(organization_id=org_id, role_id=role.id, role_code=rol, full_name=f"U {rol.value}",
             email=f"ot-{uuid4().hex[:10]}@example.com", password_hash=hash_password(CLAVE),
             status=UserStatus.ACTIVE, is_active=activo)
    db.add(u)
    db.flush()
    if client_id:
        db.add(ClientProfile(client_id=client_id, user_id=u.id))
    db.commit()
    if not activo:
        return u, None
    r = http_client.post(f"{API}/auth/login", json={"email": u.email, "password": CLAVE})
    assert r.status_code == 200, r.text
    return u, {"Authorization": f"Bearer {r.json()['access_token']}"}


class Caso:
    """Una organización propia con su gerencia, dos clientes y dos técnicos."""

    def __init__(self, db, http_client):
        self.db, self.h = db, http_client
        sufijo = uuid4().hex[:8]
        org = Organization(name=f"Servicios {sufijo}", slug=f"ot-{sufijo}")
        db.add(org)
        db.flush()
        self.org = org.id
        self.cliente = Client(organization_id=self.org, company_name="Cliente A")
        self.otro = Client(organization_id=self.org, company_name="Cliente B")
        db.add_all([self.cliente, self.otro])
        db.flush()
        self.sede = ClientSite(client_id=self.cliente.id, name="Sede A", address="Calle 1")
        self.sede_otra = ClientSite(client_id=self.otro.id, name="Sede B")
        db.add_all([self.sede, self.sede_otra])
        db.commit()
        self.admin_u, self.admin = usuario(db, http_client, self.org, RoleCode.ADMIN)
        _, self.cli = usuario(db, http_client, self.org, RoleCode.CLIENT, self.cliente.id)
        _, self.cli_otro = usuario(db, http_client, self.org, RoleCode.CLIENT, self.otro.id)
        self.tec_u, self.tec = usuario(db, http_client, self.org, RoleCode.COLLABORATOR)
        self.tec2_u, self.tec2 = usuario(db, http_client, self.org, RoleCode.COLLABORATOR)

    def post(self, ruta, quien, cuerpo=None):
        return self.h.post(f"{API}{ruta}", json=cuerpo or {}, headers=quien)

    def get(self, ruta, quien):
        return self.h.get(f"{API}{ruta}", headers=quien)

    def cotizacion(self, **cambios):
        return {"items": [{"kind": "labor", "description": "Instalar", "quantity": "2", "unit_price": "100.10"},
                          {"kind": "material", "description": "Cable", "quantity": "1.5", "unit_price": "3.33"}],
                "valid_until": (hoy() + timedelta(days=10)).isoformat(), **cambios}

    def solicitud(self):
        r = self.post("/work-requests", self.cli, {"title": "No enfría", "site_id": self.sede.id})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def borrador(self):
        rid = self.solicitud()
        assert self.post(f"/work-requests/{rid}/status", self.admin, {"status": "reviewing"}).status_code == 200
        r = self.post(f"/work-requests/{rid}/quotes", self.admin, self.cotizacion())
        assert r.status_code == 201, r.text
        return rid, r.json()["id"]

    def enviada(self):
        rid, qid = self.borrador()
        r = self.post(f"/quotes/{qid}/send", self.admin)
        assert r.status_code == 200, r.text
        return rid, qid

    def orden(self):
        _, qid = self.enviada()
        r = self.post(f"/quotes/{qid}/decision", self.cli, {"decision": "approved"})
        assert r.status_code == 200, r.text
        return r.json()["work_order_id"]

    def asignada(self):
        oid = self.orden()
        r = self.post(f"/work-orders/{oid}/assign", self.admin, {"assigned_to": self.tec_u.id})
        assert r.status_code == 200, r.text
        return oid

    def mover(self, oid, quien, estado, **extra):
        return self.post(f"/work-orders/{oid}/status", quien, {"status": estado, **extra})


__all__ = ["AuditLog", "Caso", "Quote", "WorkEvent", "WorkOrder", "WorkRequest", "usuario", "hoy", "timedelta"]
