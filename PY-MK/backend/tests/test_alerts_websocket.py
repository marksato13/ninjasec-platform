"""02-P-05: push de alertas críticas por WebSocket."""

from __future__ import annotations

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.security import create_access_token, hash_password
from app.db.models.device import Device
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.integration import Integration
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from app.modules.alerts.routers import router as alerts_router

API = "/api/v1"


def _espera_rechazo(ws):
    with pytest.raises(WebSocketDisconnect) as exc:
        ws.receive_json()
    assert exc.value.code == 4401


@pytest.mark.parametrize(
    "mensaje",
    [
        {"type": "auth", "token": "esto-no-es-un-jwt"},
        {"type": "auth", "token": ""},
        {"type": "auth", "token": 5},
        {"type": "auth"},
        {"type": "otro", "token": "x"},
        ["auth"],
        None,
    ],
)
def test_primer_mensaje_invalido_cierra_con_4401(http_client, mensaje):
    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_json(mensaje)
        _espera_rechazo(ws)


def test_mensaje_que_no_es_json_cierra_con_4401(http_client):
    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_text("no es json")
        _espera_rechazo(ws)


def test_mensaje_binario_cierra_con_4401(http_client):
    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_bytes(b"\x00\x01")
        _espera_rechazo(ws)


def test_el_token_en_la_url_ya_no_autentica(http_client, admin_token, monkeypatch):
    monkeypatch.setattr(alerts_router, "_WS_AUTH_SECONDS", 0.2)
    with http_client.websocket_connect(f"{API}/alerts/ws?token={admin_token}") as ws:
        _espera_rechazo(ws)


def test_usuario_con_estado_no_activo_es_rechazado(db, http_client, seed_data):
    role = db.query(Role).filter(Role.code == RoleCode.ADMIN.value).first()
    user = User(
        organization_id=seed_data["org"].id, role_id=role.id,
        full_name="Admin suspendido", email="admin-suspendido-ws@ninjasec.local",
        password_hash=hash_password("unused"), role_code=RoleCode.ADMIN,
        status=next(s for s in UserStatus if s != UserStatus.ACTIVE), is_active=True,
    )
    db.add(user)
    db.commit()
    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_json({"type": "auth", "token": create_access_token(user.email)})
        _espera_rechazo(ws)


def test_el_rol_cliente_es_rechazado(db, http_client, seed_data):
    role = db.query(Role).filter(Role.code == RoleCode.CLIENT.value).first()
    if role is None:
        role = Role(code=RoleCode.CLIENT.value, name="Cliente")
        db.add(role)
        db.flush()
    user = User(
        organization_id=seed_data["org"].id, role_id=role.id,
        full_name="Cliente ws", email="cliente-ws@ninjasec.local",
        password_hash=hash_password("unused"), role_code=RoleCode.CLIENT,
        status=UserStatus.ACTIVE, is_active=True,
    )
    db.add(user)
    db.commit()
    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_json({"type": "auth", "token": create_access_token(user.email)})
        _espera_rechazo(ws)


def test_admin_recibe_alertas_por_websocket(db, http_client, admin_token, seed_data):
    org_id = seed_data["org"].id
    integration = Integration(
        organization_id=org_id, connector_type="snmp",
        name="Integracion ws", base_url="https://collector.invalid",
    )
    db.add(integration)
    db.flush()
    device = Device(
        integration_id=integration.id, hostname="fw-critico-ws",
        status="offline", criticality="critical",
    )
    db.add(device)
    db.commit()

    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_json({"type": "auth", "token": admin_token})
        message = ws.receive_json()
        assert message["type"] == "alerts"
        types = {a["type"] for a in message["data"]}
        assert "critical_device_offline" in types


def test_websocket_no_filtra_por_organization_id_ajeno(db, http_client, seed_data):
    # Un usuario de otra organización no debe recibir las alertas de la
    # organización sembrada en seed_data -- aislamiento multi-tenant.
    other_org = Organization(name="Tenant ws ajeno", slug="tenant-ws-ajeno")
    db.add(other_org)
    db.flush()
    role = db.query(Role).filter(Role.code == RoleCode.ADMIN.value).first()
    other_admin = User(
        organization_id=other_org.id, role_id=role.id,
        full_name="Admin otra org", email="admin-otra-org-ws@ninjasec.local",
        password_hash=hash_password("unused"), role_code=RoleCode.ADMIN,
        status=UserStatus.ACTIVE, is_active=True,
    )
    db.add(other_admin)
    db.commit()
    other_token = create_access_token(other_admin.email)

    org_id = seed_data["org"].id
    integration = Integration(
        organization_id=org_id, connector_type="snmp",
        name="Integracion ws aislamiento", base_url="https://collector.invalid",
    )
    db.add(integration)
    db.flush()
    device = Device(
        integration_id=integration.id, hostname="fw-critico-ws-aislado",
        status="offline", criticality="critical",
    )
    db.add(device)
    db.commit()

    with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
        ws.send_json({"type": "auth", "token": other_token})
        message = ws.receive_json()
        assert message["type"] == "alerts"
        assert message["data"] == []
